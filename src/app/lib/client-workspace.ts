import "server-only";
import { prisma } from "./prisma";
import { favoriteProfessionals } from "./professional-directory";
import { activeServiceCategories } from "./service-categories";
import { REVIEW_EDIT_MS } from "@/lib/payment-rules";

export const requestInclude = {
  professional: { select: { id: true, name: true, businessName: true, specialty: true, profilePhotoMime: true } },
  attachments: { where: { messageId: null }, select: { id: true, name: true, mime: true, size: true } },
  quotes: { orderBy: { createdAt: "desc" as const }, include: { invoice: true } },
  booking: true,
  events: { orderBy: { createdAt: "asc" as const } },
} as const;

export const professionalRequestInclude = {
  ...requestInclude,
  client: { select: { id: true, name: true, phone: true, email: true } },
} as const;

export async function clientInterventions(clientId: number, selected?: number) {
  const where = { clientId, kind: { not: "MESSAGE" }, OR: [{ status: { in: ["BOOKED", "EN_ROUTE", "IN_PROGRESS", "COMPLETED", "CANCELLED", "REJECTED"] } }, { events: { some: { status: "BOOKED" } } }] };
  const records = await prisma.serviceRequest.findMany({ where, include: requestInclude, orderBy: { updatedAt: "desc" }, take: 100 });
  if (selected && !records.some((r) => r.id === selected)) {
    const record = await prisma.serviceRequest.findFirst({ where: { ...where, id: selected }, include: requestInclude });
    if (record) records.unshift(record);
  }
  return records;
}

export async function clientWorkspace(clientId: number, before?: number, selectedIntervention?: number) {
  const [requests, conversations, confirmedInterventions, equipment, favorites, notifications, complaints, profile, activeCount, completedCount, quoteCount, appointmentCount] = await Promise.all([
    prisma.serviceRequest.findMany({ where: { clientId, kind: { not: "MESSAGE" }, ...(before ? { id: { lt: before } } : {}) }, include: requestInclude, orderBy: { id: "desc" }, take: 100 }),
    prisma.serviceRequest.findMany({ where: { clientId, OR: [{ kind: "MESSAGE" }, { conversationId: null }] }, include: requestInclude, orderBy: { updatedAt: "desc" }, take: 100 }),
    clientInterventions(clientId, selectedIntervention),
    prisma.equipment.findMany({ where: { clientId }, include: { reminders: { orderBy: { dueAt: "asc" } } }, orderBy: { createdAt: "desc" }, take: 100 }),
    favoriteProfessionals(clientId),
    prisma.clientNotification.findMany({ where: { userId: clientId }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.complaint.findMany({ where: { clientId, reportReason: null }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.user.findUniqueOrThrow({ where: { id: clientId }, select: { name: true, email: true, phone: true, address: true, city: true, notificationEnabled: true, profilePhotoMime: true } }),
    prisma.serviceRequest.count({ where: { clientId, kind: { not: "MESSAGE" }, status: { notIn: ["CANCELLED", "COMPLETED", "REJECTED"] } } }),
    prisma.serviceRequest.count({ where: { clientId, status: "COMPLETED" } }),
    prisma.quote.count({ where: { request: { clientId, status: "QUOTED" }, status: "PENDING", validUntil: { gt: new Date() } } }),
    prisma.booking.count({ where: { request: { clientId }, status: "CONFIRMED", startsAt: { gte: new Date() } } }),
  ]);
  const categories = await activeServiceCategories();
  return { categories, requests, conversations, confirmedInterventions, olderCursor: requests.length === 100 ? requests[requests.length - 1].id : null, equipment, favorites, notifications, complaints, profile, stats: { activeCount, completedCount, quoteCount, appointmentCount }, aiEnabled: Boolean(process.env.GEMINI_API_KEY) };
}

export async function clientReviewHistory(clientId: number, before?: number) {
  const pageSize = 20;
  const rows = await prisma.professionalReview.findMany({
    where: { clientId, ...(before ? { id: { lt: before } } : {}) },
    orderBy: { id: "desc" }, take: pageSize + 1,
    select: { id: true, rating: true, comment: true, createdAt: true, published: true,
      professional: { select: { id: true, name: true, businessName: true, profilePhotoMime: true } } },
  });
  const now = Date.now();
  const reviews = rows.slice(0, pageSize).map(review => ({
    ...review, createdAt: review.createdAt.toISOString(), editable: now < +review.createdAt + REVIEW_EDIT_MS,
  }));
  return { reviews, before, next: rows.length > pageSize ? reviews.at(-1)?.id : undefined };
}
export type Workspace = Awaited<ReturnType<typeof clientWorkspace>>;
export type Serialized<T> = T extends Date ? string : T extends Array<infer U> ? Serialized<U>[] : T extends object ? { [K in keyof T]: Serialized<T[K]> } : T;
export type WorkspaceData = Serialized<Workspace>;
