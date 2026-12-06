import "server-only";
import { prisma } from "./prisma";
import { createReviewReportNotifications, emitReviewNotifications } from "./review-report-notifications";
import { ANALYSIS_PENDING, HIGH_TOXICITY_REPORT_REASON, ML_REVIEW_SOURCE, PENDING_MODERATION } from "./review-visibility";

const actions = { low: "publish", medium: "publish_and_flag", high: "pending_moderation" } as const;

export async function analyzePendingReview(reviewId: number, token: string) {
  const pending = { id: reviewId, moderationStatus: ANALYSIS_PENDING, analysisToken: token };
  const review = await prisma.professionalReview.findFirst({
    where: pending, select: { comment: true, professional: { select: { id: true, notificationEnabled: true } } },
  });
  if (!review) return "unchanged";

  const prediction = await predict(review.comment);
  if (!prediction) return ANALYSIS_PENDING;
  const { level, score } = prediction;
  const published = level !== "high";
  const status = published ? "NONE" : PENDING_MODERATION;
  const result = await prisma.$transaction(async tx => {
    const updated = await tx.professionalReview.updateMany({
      where: pending,
      data: { published, moderationStatus: status, toxicityScore: score, toxicityLevel: level, toxicityModelVersion: "v4", analysisToken: null },
    });
    if (!updated.count) return { status: "unchanged", notifications: [] };
    if (level !== "low") {
      const reason = level === "medium"
        ? "V4 · Suspicion intermédiaire. Signalement automatique à examiner."
        : HIGH_TOXICITY_REPORT_REASON;
      await tx.reviewReport.upsert({
        where: { reviewId_source: { reviewId, source: ML_REVIEW_SOURCE } },
        create: { reviewId, source: ML_REVIEW_SOURCE, reason },
        update: { reason, status: "OPEN", createdAt: new Date() },
      });
    }
    const notifications = level === "low" ? [] : await createReviewReportNotifications(tx, reviewId);
    const notification = published && review.professional.notificationEnabled
      ? await tx.clientNotification.create({ data: { userId: review.professional.id, title: "Un client a publié un avis sur votre profil", href: "/professionnel/avis", type: "REVIEW_RECEIVED" } })
      : undefined;
    if (notification) notifications.push(notification);
    return { status, notifications };
  });
  await emitReviewNotifications(result.notifications);
  return result.status;
}

async function predict(text: string) {
  const base = process.env.TOXIC_REVIEWS_API_URL?.trim();
  const key = process.env.TOXIC_REVIEWS_API_KEY?.trim();
  if (!base || !key) {
    console.warn("[Toxic reviews] Configuration manquante.");
    return null;
  }
  try {
    const url = new URL("/predict", base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      console.warn("[Toxic reviews] URL de service invalide.");
      return null;
    }
    const response = await fetch(url, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(2000),
      headers: { "Content-Type": "application/json", "X-API-Key": key },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) {
      console.warn("[Toxic reviews] Réponse HTTP du service.", response.status);
      return null;
    }
    const data = await response.json();
    const level: keyof typeof actions | null = data?.level === "low" || data?.level === "medium" || data?.level === "high" ? data.level : null;
    const score = data?.toxicity_score;
    if (level === null || data.model_version !== "v4" || data.is_flagged !== (level !== "low") ||
        data.recommended_action !== actions[level] || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 1) {
      console.warn("[Toxic reviews] Réponse V4 invalide.");
      return null;
    }
    return { level, score };
  } catch (error) {
    console.warn("[Toxic reviews] Échec du service.", error instanceof Error && error.name === "TimeoutError" ? "timeout" : "transport_or_response");
    return null;
  }
}
