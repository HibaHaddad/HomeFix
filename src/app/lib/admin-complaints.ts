import "server-only";
import { requireAdmin } from "@/app/lib/admin-access";
import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { emitChatEvent } from "@/app/lib/chat-events";
import { audit } from "./admin-audit";
import { complaintStatuses, complaintDateRange, resolvedFilter, type AdminComplaintFilters } from "@/lib/admin-complaint-filters";
import { supportHref, reportCanReceiveInformation, reportHref, reportStatuses } from "@/lib/support-complaints";
export { parseAdminComplaintFilters } from "@/lib/admin-complaint-filters";
export type { AdminComplaintFilters } from "@/lib/admin-complaint-filters";

const PAGE_SIZE = 20;
const MAX_PAGE = 100_000;

export class AdminComplaintError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function complaintWhere(filters: AdminComplaintFilters, status: string): Prisma.ComplaintWhereInput {
  const reference = /^(?:REC-|#)?(\d+)$/i.exec(filters.q);
  const referenceId = reference ? Number(reference[1]) : 0;
  return {
    reportReason: filters.view ? filters.reason && filters.reason !== "ALL" ? filters.reason : { not: null } : null,
    ...(filters.professional ? { professionalId: Number(filters.professional) } : {}),
    ...(!filters.view && status === resolvedFilter ? { status: { in: ["RESOLVED", "CLOSED"] } }
      : status !== "ALL" ? { status } : {}),
    ...(filters.priority !== "ALL" ? { priority: filters.priority } : {}),
    ...(filters.role !== "ALL" ? { client: { role: filters.role } } : {}),
    ...(filters.from || filters.to ? { createdAt: complaintDateRange(filters) } : {}),
    ...(filters.q ? {
      OR: [
        ...(Number.isSafeInteger(referenceId) && referenceId > 0 && referenceId <= 2147483647 ? [{ id: referenceId }] : []),
        { subject: { contains: filters.q, mode: "insensitive" as const } },
        { message: { contains: filters.q, mode: "insensitive" as const } },
        { client: { name: { contains: filters.q, mode: "insensitive" as const } } },
        { client: { email: { contains: filters.q, mode: "insensitive" as const } } },
        ...(filters.view ? [
          { reportedName: { contains: filters.q, mode: "insensitive" as const } },
          { professional: { name: { contains: filters.q, mode: "insensitive" as const } } },
          { professional: { businessName: { contains: filters.q, mode: "insensitive" as const } } },
        ] : []),
      ],
    } : {}),
  };
}

export async function getAdminComplaintList(filters: AdminComplaintFilters) {
  const access = await requireAdmin();
  if ("error" in access) throw new Error("Accès administrateur requis pour consulter les réclamations.");
  if (!Number.isSafeInteger(filters.page) || filters.page < 1 || filters.page > MAX_PAGE) {
    throw new RangeError("Invalid admin complaint pagination");
  }

  const statusGroups = await prisma.complaint.groupBy({
    by: ["status"], where: { reportReason: filters.view ? { not: null } : null }, orderBy: { status: "asc" }, _count: { _all: true },
  });
  const counts = Object.fromEntries(statusGroups.map(({ status, _count }) => [status, _count._all]));
  const statuses = filters.view ? Object.keys(reportStatuses) : [...new Set([...Object.keys(complaintStatuses), ...statusGroups.map(({ status }) => status)])];
  const status = filters.status === "ALL" || statuses.includes(filters.status) || (!filters.view && filters.status === resolvedFilter)
    ? filters.status : "ALL";
  const effectiveFilters = { ...filters, status };
  const where = complaintWhere(effectiveFilters, status);
  const matching = await prisma.complaint.count({ where });
  const pageCount = Math.ceil(matching / PAGE_SIZE);
  const page = Math.min(filters.page, Math.max(1, pageCount));
  const complaints = await prisma.complaint.findMany({
    where,
    orderBy: [{ createdAt: filters.sort === "oldest" ? "asc" : "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      subject: true,
      status: true,
      priority: true,
      response: true,
      createdAt: true,
      reportReason: true,
      reportedName: true,
      closedAt: true,
      client: { select: { id: true, name: true, email: true, role: true, profilePhotoMime: true } },
      professional: { select: { id: true, name: true, businessName: true, profilePhotoMime: true } },
      request: { select: { id: true, title: true } },
    },
  });

  return {
    complaints,
    statuses,
    filters: effectiveFilters,
    stats: {
      total: statusGroups.reduce((total, group) => total + group._count._all, 0),
      pending: counts.OPEN ?? 0, inProgress: counts.IN_PROGRESS ?? 0,
      resolved: (counts.RESOLVED ?? 0) + (filters.view ? 0 : counts.CLOSED ?? 0), rejected: counts.REJECTED ?? 0,
    },
    matching,
    page,
    pageCount,
    pageSize: PAGE_SIZE,
  };
}

export async function getAdminComplaintDetail(id: number) {
  const access = await requireAdmin();
  if ("error" in access) throw new Error("Accès administrateur requis pour consulter les réclamations.");
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return null;

  const complaint = await prisma.complaint.findUnique({
    where: { id },
    select: {
      id: true,
      subject: true,
      message: true,
      status: true,
      priority: true,
      response: true,
      createdAt: true,
      updatedAt: true,
      reportReason: true,
      reportedName: true,
      closedAt: true,
      professional: { select: { id: true, name: true, businessName: true, email: true, phone: true, specialty: true } },
      informationRequests: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, message: true, reply: true, createdAt: true, repliedAt: true } },
      client: { select: { id: true, name: true, email: true, phone: true, role: true, profilePhotoMime: true } },
      attachments: { select: { id: true, name: true, size: true, mime: true }, orderBy: { createdAt: "asc" } },
      request: { select: { id: true, title: true, category: true, status: true, createdAt: true, attachments: { where: { messageId: null }, select: { id: true, name: true, size: true, mime: true } } } },
    },
  });
  if (!complaint) return null;
  const [history, previousReports] = await Promise.all([
    prisma.adminAuditLog.findMany({ where: { target: `complaint:${id}`, action: { in: ["COMPLAINT_RESPONSE", "COMPLAINT_STATUS", "COMPLAINT_PRIORITY", "REPORT_INFORMATION", "REPORT_CLOSED"] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, actorName: true, action: true, reason: true, details: true, createdAt: true } }),
    complaint.professional ? prisma.complaint.count({ where: { professionalId: complaint.professional.id, reportReason: { not: null }, id: { lt: id } } }) : 0,
  ]);
  return { ...complaint, history, previousReports };
}

export function validateAdminComplaintResponse(value: unknown) {
  if (typeof value !== "string") {
    throw new AdminComplaintError("La réponse doit être un texte.", 400);
  }
  const response = value.trim();
  if (response.length < 10 || response.length > 3000) {
    throw new AdminComplaintError("La réponse doit contenir entre 10 et 3 000 caractères.", 400);
  }
  return response;
}

export async function emitComplaintNotification(notification: { id: number; userId: number; title: string; href: string | null; type: string; createdAt: Date } | null) {
  if (notification) await emitChatEvent(notification.userId, "notification:new", { ...notification, createdAt: notification.createdAt.toISOString() });
}

export async function notifyReportClient(
  tx: Prisma.TransactionClient,
  { clientId, client }: { clientId: number; client: { notificationEnabled: boolean } },
  id: number,
  title: string,
) {
  if (!client.notificationEnabled) return null;
  return tx.clientNotification.create({
    data: { userId: clientId, title, type: "INFO", href: reportHref(id) },
    select: { id: true, userId: true, title: true, href: true, type: true, createdAt: true },
  });
}

export async function sendAdminComplaintResponse(id: number, rawResponse: unknown, information = false) {
  const access = await requireAdmin();
  if ("error" in access) return { error: access.error } as const;
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
    throw new AdminComplaintError("Identifiant de réclamation invalide.", 400);
  }
  const response = validateAdminComplaintResponse(rawResponse);

  const result = await prisma.$transaction(async (tx) => {
    if (information) {
      const report = await tx.complaint.findFirst({ where: { id, reportReason: { not: null } }, select: { clientId: true, status: true, closedAt: true, client: { select: { notificationEnabled: true } } } });
      if (!report) throw new AdminComplaintError("Signalement introuvable.", 404);
      if (!reportCanReceiveInformation(report.status, report.closedAt)) throw new AdminComplaintError("La décision a déjà été rendue.", 409);
      if (await tx.complaintInformationRequest.findFirst({ where: { complaintId: id, reply: null }, select: { id: true } })) {
        throw new AdminComplaintError("Une demande d’informations attend déjà une réponse.", 409);
      }
      const question = await tx.complaintInformationRequest.create({ data: { complaintId: id, message: response } });
      await audit(tx, access.admin, "REPORT_INFORMATION", `complaint:${id}`, undefined, { questionId: question.id });
      const notification = await notifyReportClient(tx, report, id, "HomeFix demande des informations complémentaires sur votre signalement.");
      return { complaintId: id, notification };
    }
    const updated = await tx.complaint.updateMany({
      where: { id, OR: [{ response: null }, { response: "" }] },
      data: { response },
    });
    if (updated.count !== 1) {
      const existing = await tx.complaint.findUnique({ where: { id }, select: { id: true } });
      if (!existing) throw new AdminComplaintError("Réclamation introuvable.", 404);
      throw new AdminComplaintError("Une réponse a déjà été envoyée pour cette réclamation.", 409);
    }

    const complaint = await tx.complaint.findUniqueOrThrow({
      where: { id },
      select: { id: true, subject: true, reportReason: true, clientId: true, client: { select: { notificationEnabled: true, role: true } } },
    });
    await audit(tx, access.admin, "COMPLAINT_RESPONSE", `complaint:${id}`, undefined, { responseLength: response.length });
    const notification = complaint.reportReason
      ? await notifyReportClient(tx, complaint, id, "HomeFix a répondu à votre signalement.")
      : complaint.client.notificationEnabled
      ? await tx.clientNotification.create({
        data: {
          userId: complaint.clientId,
          title: `Une réponse à votre réclamation « ${complaint.subject} » est disponible.`,
          type: "INFO",
          href: supportHref(id, complaint.client.role),
        },
        select: { id: true, userId: true, title: true, href: true, type: true, createdAt: true },
      })
      : null;
    return { complaintId: complaint.id, notification };
  }, information ? { isolationLevel: "Serializable" } : undefined);

  await emitComplaintNotification(result.notification);

  return { ok: true, complaintId: result.complaintId } as const;
}

export function adminComplaintActionErrorResponse(error: unknown) {
  if (error instanceof AdminComplaintError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  console.error("[Admin complaints] sending response", error);
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
    if (error.code === "P2034") {
      return Response.json({ error: "La réclamation vient d’être traitée. Actualisez la page." }, { status: 409 });
    }
    if (["P1000", "P1001", "P1002", "P1008", "P1010", "P1017", "P2024"].includes(error.code)) {
      return Response.json({ error: "La base de données est temporairement indisponible. Réessayez." }, { status: 503 });
    }
  }
  if (error instanceof Error && ["PrismaClientInitializationError", "PrismaClientRustPanicError"].includes(error.name)) {
    return Response.json({ error: "La base de données est temporairement indisponible. Réessayez." }, { status: 503 });
  }
  return Response.json({ error: "La réponse n’a pas pu être enregistrée. Réessayez." }, { status: 500 });
}
