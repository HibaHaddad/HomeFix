import { adminMutation } from "@/app/lib/admin-http";
import { prisma } from "@/app/lib/prisma";
import { audit } from "@/app/lib/admin-audit";
import { adminId, adminObject, adminText, AdminActionError } from "@/lib/admin-validation";
import { analyzePendingReview } from "@/app/lib/toxic-reviews";
import { ANALYSIS_PENDING, COMMENT_REJECTED, ratingOnlyStatuses } from "@/app/lib/review-visibility";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return adminMutation(request, async admin => {
    const id = adminId((await params).id);
    const body = adminObject(await request.json().catch(() => null), ["action", "reason"]);
    if (body.action === "RETRY_ANALYSIS") {
      const review = await prisma.professionalReview.findUnique({ where: { id }, select: { moderationStatus: true, analysisToken: true } });
      if (!review) throw new AdminActionError("Avis introuvable.", 404);
      if (review.moderationStatus !== ANALYSIS_PENDING || !review.analysisToken) throw new AdminActionError("Cet avis n’est pas en attente d’analyse.", 409);
      let status;
      try { status = await analyzePendingReview(id, review.analysisToken); }
      catch {
        console.warn("[Toxic reviews] Nouvelle tentative différée.");
        throw new AdminActionError("Analyse indisponible. Réessayez dans un instant.", 503);
      }
      if (status === ANALYSIS_PENDING) throw new AdminActionError("Analyse indisponible. Réessayez dans un instant.", 503);
      if (status === "unchanged") throw new AdminActionError("L’avis a changé. Actualisez la page.", 409);
      return Response.json({ ok: true, moderationStatus: status });
    }
    const reason = adminText(body.reason, "Motif");
    if (!["HIDE", "PUBLISH", "DISMISS_REPORTS"].includes(String(body.action))) throw new AdminActionError("Décision invalide.");
    await prisma.$transaction(async tx => {
      const review = await tx.professionalReview.findUnique({ where: { id }, select: { id: true, published: true, moderationStatus: true } });
      if (!review) throw new AdminActionError("Avis introuvable.", 404);
      if (body.action !== "DISMISS_REPORTS") {
        const published = body.action === "PUBLISH";
        const moderationStatus = published ? "APPROVED" : ratingOnlyStatuses.includes(review.moderationStatus) ? COMMENT_REJECTED : "HIDDEN";
        await tx.professionalReview.update({ where: { id }, data: { published, moderationStatus, moderationReason: reason, analysisToken: null } });
      }
      await tx.reviewReport.updateMany({ where: { reviewId: id, status: "OPEN" }, data: { status: body.action === "DISMISS_REPORTS" ? "DISMISSED" : "RESOLVED" } });
      await audit(tx, admin, `REVIEW_${body.action}`, `review:${id}`, reason, { previousPublished: review.published, previousModeration: review.moderationStatus });
    }, { isolationLevel: "Serializable" });
    return Response.json({ ok: true });
  });
}
