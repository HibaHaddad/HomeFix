import "server-only";
import { prisma } from "./prisma";
import { adminPage } from "@/lib/admin-validation";
import type { Prisma } from "@/generated/prisma/client";
import { accountingTotals } from "./payment-accounting";
import { paymentPeriod } from "@/lib/admin-payment-filters";
import { ANALYSIS_PENDING, COMMENT_REJECTED, HIGH_TOXICITY_REPORT_REASON, ML_REVIEW_SOURCE, PENDING_MODERATION } from "./review-visibility";
export type OpsParams = Record<string, string | string[] | undefined>;
export function opsFilters(params: OpsParams, allowed: string[] = []) {
  const one = (key: string) => { const v = params[key]; return Array.isArray(v) ? v[0] ?? "" : v ?? ""; };
  return { q: one("q").trim().slice(0, 100), status: allowed.includes(one("status")) ? one("status") : "ALL", page: adminPage(params.page) };
}
async function paging(total: number, requested: number, take = 20) {
  const page = Math.min(requested, Math.max(1, Math.ceil(total / take)));
  return { total, page, skip: (page - 1) * take, take };
}
const hiddenReviewStatuses = ["HIDDEN", COMMENT_REJECTED];
const reviewScopes: Record<string, Prisma.ProfessionalReviewWhereInput> = {
  PUBLISHED: { published: true },
  PENDING: { moderationStatus: { in: [ANALYSIS_PENDING, PENDING_MODERATION] } },
  HIDDEN: { moderationStatus: { in: hiddenReviewStatuses } },
  REPORTED: { reports: { some: { status: "OPEN" } } },
  UNPUBLISHED: { published: false, moderationStatus: { notIn: hiddenReviewStatuses } },
};
export const reviewStatuses = Object.keys(reviewScopes);
export function reviewFilters(params: OpsParams) {
  const rating = typeof params.rating === "string" && /^(?:[1-5]|none)$/.test(params.rating) ? params.rating : "";
  return { ...opsFilters(params, reviewStatuses), rating, oldest: params.sort === "oldest" };
}

export async function adminReviews(filters: ReturnType<typeof reviewFilters>, reviewId?: number) {
  const where: Prisma.ProfessionalReviewWhereInput = {
    id: reviewId,
    ...reviewScopes[filters.status],
    ...(filters.rating ? { rating: filters.rating === "none" ? null : Number(filters.rating) } : {}),
    ...(filters.q ? { OR: [
      { comment: { contains: filters.q, mode: "insensitive" } },
      { client: { name: { contains: filters.q, mode: "insensitive" } } },
      { professional: { name: { contains: filters.q, mode: "insensitive" } } },
      { professional: { businessName: { contains: filters.q, mode: "insensitive" } } },
    ] } : {}),
  };
  const count = (scope?: Prisma.ProfessionalReviewWhereInput) => prisma.professionalReview.count({ where: scope });
  const [total, all, published, pending, reported, flagged, hidden] = await Promise.all([
    count(where), count(), count(reviewScopes.PUBLISHED), count(reviewScopes.PENDING),
    prisma.reviewReport.count({ where: { status: "OPEN" } }), count(reviewScopes.REPORTED), count(reviewScopes.HIDDEN),
  ]);
  const p = await paging(total, filters.page, 4);
  const order = filters.oldest ? "asc" : "desc";
  const rows = await prisma.professionalReview.findMany({
    where, skip: p.skip, take: p.take, orderBy: [{ createdAt: order }, { id: order }],
    select: {
      id: true, rating: true, comment: true, published: true, moderationStatus: true, moderationReason: true,
      createdAt: true, requestId: true, toxicityScore: true, toxicityLevel: true, toxicityModelVersion: true,
      client: { select: { id: true, name: true, profilePhotoMime: true } },
      professional: { select: { id: true, name: true, businessName: true, profilePhotoMime: true } },
      reports: { where: { status: "OPEN" }, take: 20, orderBy: { createdAt: "desc" },
        select: { id: true, reason: true, source: true, createdAt: true } },
      _count: { select: { reports: { where: { status: "OPEN" } } } },
    },
  });
  // Normalize historical wording before passing the reports to the client.
  const legacy = "V4 · Forte suspicion. Commentaire en attente d’une décision humaine.";
  for (const row of rows) for (const report of row.reports) {
    if (report.source === ML_REVIEW_SOURCE && report.reason === legacy) report.reason = HIGH_TOXICITY_REPORT_REASON;
  }
  return { ...p, rows, published, pending, reported, flagged, hidden, all };
}
export async function adminConversations(filters: ReturnType<typeof opsFilters>) {
  const where: Prisma.ServiceRequestWhereInput = { conversationId: null, ...(filters.q ? { OR: [{ title: { contains: filters.q, mode: "insensitive" } }, { client: { name: { contains: filters.q, mode: "insensitive" } } }, { professional: { name: { contains: filters.q, mode: "insensitive" } } }, { professional: { businessName: { contains: filters.q, mode: "insensitive" } } }] } : {}), AND: [{ OR: [{ kind: "MESSAGE" }, { messages: { some: {} } }, { interventions: { some: { messages: { some: {} } } } }] }] };
  const total = await prisma.serviceRequest.count({ where });
  const p = await paging(total, filters.page);
  const rows = await prisma.serviceRequest.findMany({ where, skip: p.skip, take: p.take, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select: { id: true, title: true, updatedAt: true, client: { select: { id: true, name: true, profilePhotoMime: true } }, professional: { select: { id: true, name: true, businessName: true, profilePhotoMime: true } } } });
  return { ...p, rows };
}
export async function adminAudit(filters: ReturnType<typeof opsFilters> & {
  actorId?: number; actions?: string[]; from?: string; to?: string; matchingActions?: string[];
}) {
  const text = { contains: filters.q, mode: "insensitive" as const };
  const where: Prisma.AdminAuditLogWhereInput = {
    createdAt: paymentPeriod(filters.from, filters.to).createdAt,
    ...(filters.actorId !== undefined && { actorId: filters.actorId }),
    ...(filters.actions && { action: { in: filters.actions } }),
    ...(filters.status !== "ALL" && { action: filters.status }),
    ...(filters.q && { OR: [
      { actorName: text }, { target: text }, { reason: text }, { action: text },
      { action: { in: filters.matchingActions ?? [] } },
    ] }),
  };
  const total = await prisma.adminAuditLog.count({ where });
  const p = await paging(total, filters.page, 8);
  const rows = await prisma.adminAuditLog.findMany({ where, skip: p.skip, take: p.take, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  return { ...p, rows };
}
export const paymentStatuses = ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED", "OPEN", "PENDING", "PROCESSING", "FAILED", "EXPIRED", "CREATING"];
export async function adminPayments(filters: ReturnType<typeof opsFilters> & { from?: string; to?: string }) {
  const period = paymentPeriod(filters.from, filters.to);
  const scope: Prisma.CheckoutPaymentWhereInput = { livemode: false, createdAt: period.createdAt, ...(filters.q ? { OR: [{ id: { contains: filters.q } }, { paymentIntentId: { contains: filters.q } }, { invoice: { quote: { request: { client: { name: { contains: filters.q, mode: "insensitive" } } } } } }, { invoice: { quote: { request: { professional: { name: { contains: filters.q, mode: "insensitive" } } } } } }, { invoice: { quote: { request: { professional: { businessName: { contains: filters.q, mode: "insensitive" } } } } } }, { invoice: { quote: { request: { title: { contains: filters.q, mode: "insensitive" } } } } }] } : {}) };
  const [groups, totals, pendingRefunds, currencyGroups, pendingPayments] = await Promise.all([
    prisma.checkoutPayment.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
    accountingTotals(),
    prisma.adminRefund.count({ where: { status: "PENDING" } }),
    prisma.checkoutPayment.groupBy({ by: ["currency"], where: { livemode: false, status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"] } }, _sum: { stripeAmount: true } }),
    prisma.checkoutPayment.count({ where: { livemode: false, status: { in: ["CREATING", "OPEN", "PENDING", "PROCESSING"] } } }),
  ]);
  const counts: Record<string, number> = Object.fromEntries(groups.map(group => [group.status, group._count._all]));
  counts.ALL = groups.reduce((sum, group) => sum + group._count._all, 0);
  const where = filters.status === "ALL" ? scope : { ...scope, status: filters.status };
  const p = await paging(counts[filters.status] ?? 0, filters.page);
  const rows = await prisma.checkoutPayment.findMany({
    where, skip: p.skip, take: p.take,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, status: true, amountMillimes: true, stripeAmount: true, currency: true, createdAt: true, paymentIntentId: true,
      allocation: true,
      refund: { select: { status: true, stripeRefundId: true, createdAt: true, updatedAt: true } },
      invoice: { select: { id: true, receiptUrl: true, receiptNumber: true, paymentReference: true, quote: { select: { request: { select: {
        id: true, title: true, client: { select: { id: true, name: true, profilePhotoMime: true } },
        professional: { select: { id: true, name: true, businessName: true, profilePhotoMime: true } },
      } } } } } },
    },
  });
  return { ...p, rows, counts, ...totals, pendingRefunds, currencyGroups, pendingPayments };
}
