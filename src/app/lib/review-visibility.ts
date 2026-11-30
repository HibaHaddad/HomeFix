import type { Prisma } from "@/generated/prisma/client";

export const ANALYSIS_PENDING = "analysis_pending";
export const PENDING_MODERATION = "pending_moderation";
export const COMMENT_REJECTED = "comment_rejected";
export const ML_REVIEW_SOURCE = "ML_V4";
export const HIGH_TOXICITY_REPORT_REASON = "Forte suspicion. Commentaire en attente d’une décision de l'admin";
export const ratingOnlyStatuses = [ANALYSIS_PENDING, PENDING_MODERATION, COMMENT_REJECTED];

export const reviewTextVisible = { published: true, moderationStatus: { notIn: [...ratingOnlyStatuses, "HIDDEN"] } } satisfies Prisma.ProfessionalReviewWhereInput;

export const reviewCountsForRating = {
  OR: [
    { published: true },
    { rating: { not: null }, moderationStatus: { in: ratingOnlyStatuses } },
  ],
} satisfies Prisma.ProfessionalReviewWhereInput;
