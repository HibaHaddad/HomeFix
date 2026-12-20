import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./prisma";
import { emitChatEvent } from "./chat-events";
import { validateSupportComplaint, validateProfessionalReport, SupportComplaintError, SUPPORT_FILE_LIMIT, SUPPORT_TOTAL_LIMIT } from "@/lib/support-complaints";
import { detectSanctions } from "./sanctions";
import { approvedProfessional } from "./contract-access";
import { visibleProfessional } from "./professional-directory";

export type SupportFile = { name: string; mime: string; data: Uint8Array<ArrayBuffer> };
export async function supportFiles(files: File[]): Promise<SupportFile[]> {
  if (files.length > 3 || files.reduce((sum, file) => sum + file.size, 0) > SUPPORT_TOTAL_LIMIT) throw new SupportComplaintError("Joignez au maximum 3 fichiers, pour un total de 10 Mo.");
  return Promise.all(files.map(async file => {
    if (file.size === 0 || file.size > SUPPORT_FILE_LIMIT) throw new SupportComplaintError("Chaque fichier doit contenir des données et ne pas dépasser 5 Mo.");
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = new TextDecoder().decode(data.slice(0, 5)) === "%PDF-";
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => data[index] === byte);
    const jpg = data[0] === 255 && data[1] === 216 && data[2] === 255;
    const mime = pdf && /\.pdf$/i.test(file.name) ? "application/pdf" : png && /\.png$/i.test(file.name) ? "image/png" : jpg && /\.jpe?g$/i.test(file.name) ? "image/jpeg" : null;
    if (!mime) throw new SupportComplaintError("Formats autorisés : PDF, JPG et PNG. Le contenu doit correspondre au fichier.");
    return { name: file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").slice(0, 160), mime, data };
  }));
}

export async function storeClientComplaint(tx: Prisma.TransactionClient, clientId: number, value: unknown, files: SupportFile[] = [], report?: ReturnType<typeof validateProfessionalReport>, professional = false, submission?: { submissionId: string; submissionHash: string }) {
  // Complaint.clientId identifies the author. professionalId is reserved for the target of a report.
  const input = report ?? validateSupportComplaint(value, professional);
  const access = professional ? approvedProfessional : { role: "CLIENT", status: "ACTIVE", isSuspended: false };
  const client = await tx.user.findFirst({ where: { id: clientId, ...access }, select: { name: true, businessName: true } });
  if (!client || (professional && report)) throw new SupportComplaintError("Accès non autorisé.", 403);
  const owner = professional ? { professionalId: clientId } : { clientId };
  if ("requestId" in input && input.requestId && !await tx.serviceRequest.findFirst({
    where: { id: input.requestId, ...owner, kind: { not: "MESSAGE" } }, select: { id: true },
  })) throw new SupportComplaintError("Cette intervention ne vous appartient pas ou n’est pas disponible.", 404);
  let reportedName: string | undefined;
  if (report) {
    const professional = await tx.user.findFirst({ where: { ...visibleProfessional, id: report.professionalId }, select: { name: true, businessName: true } });
    if (!professional) throw new SupportComplaintError("Ce professionnel n’est plus disponible.", 404);
    reportedName = professional.businessName || professional.name;
    const duplicate = await tx.complaint.findFirst({
      where: {
        clientId, professionalId: report.professionalId, reportReason: report.reportReason,
        message: report.message,
      },
      select: { id: true },
    });
    if (duplicate) throw new SupportComplaintError("Vous avez déjà envoyé un signalement similaire pour ce professionnel. Consultez Mes signalements pour en suivre le traitement.", 409);
  }
  if (await tx.complaint.count({ where: { clientId, createdAt: { gte: new Date(Date.now() - 60000) } } }) >= 5) throw new SupportComplaintError("Veuillez patienter une minute avant d’envoyer une nouvelle demande.", 429);
  const complaint = await tx.complaint.create({ data: { clientId, ...input, ...submission, reportedName, attachments: { create: files.map(file => ({ name: file.name, mime: file.mime, size: file.data.byteLength, data: file.data })) } }, select: { id: true, requestId: true } });
  const admins = await tx.user.findMany({ where: { role: "ADMIN", isSuspended: false, notificationEnabled: true }, select: { id: true } });
  const authorName = professional ? client.businessName || client.name : client.name;
  const event = report ? "Nouveau signalement"
    : professional && input.message.startsWith("Demande d’aide · ") ? "Nouvelle demande d’aide" : "Nouvelle réclamation";
  const notifications = admins.length ? await tx.clientNotification.createManyAndReturn({
    data: admins.map(admin => ({
      userId: admin.id, title: `${event} de ${authorName} · ${input.subject}`, type: "INFO",
      href: `/admin/${report ? "signalements" : "reclamations"}/${complaint.id}`,
    })),
    select: { id: true, userId: true, title: true, href: true, type: true, createdAt: true },
  }) : [];
  return { complaint, notifications };
}

export async function createClientComplaint(clientId: number, input: unknown, files: SupportFile[], professional = false, key: string | null = null) {
  if (key !== null && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(key)) {
    throw new SupportComplaintError("Identifiant d’envoi invalide.");
  }
  const submission = key ? {
    submissionId: key,
    submissionHash: createHash("sha256").update(JSON.stringify([
      validateSupportComplaint(input, professional),
      files.map(f => [f.name, f.mime, createHash("sha256").update(f.data).digest("hex")]),
    ])).digest("hex"),
  } : undefined;
  async function replay() {
    if (!submission) return null;
    const saved = await prisma.complaint.findUnique({
      where: { clientId_submissionId: { clientId, submissionId: submission.submissionId } },
      select: { id: true, submissionHash: true },
    });
    if (saved && saved.submissionHash !== submission.submissionHash) {
      throw new SupportComplaintError("Cet envoi a déjà été enregistré. Consultez votre historique avant de créer une autre demande.", 409);
    }
    return saved && { id: saved.id };
  }
  const previous = await replay();
  if (previous) return previous;
  // A concurrent submit can commit after the read. Only the winner publishes events.
  const result = await prisma.$transaction(tx => storeClientComplaint(tx, clientId, input, files, undefined, professional, submission), { isolationLevel: "Serializable" })
    .catch(async error => {
      const saved = await replay();
      if (saved) return { complaint: { ...saved, requestId: null }, notifications: [] };
      throw error;
    });
  for (const notification of result.notifications) await emitChatEvent(notification.userId, "notification:new", { ...notification, createdAt: notification.createdAt.toISOString() });
  if (!professional && result.complaint.requestId) { try { await detectSanctions(result.complaint.requestId); } catch (error) { console.error("Sanction detection deferred", error instanceof Error ? error.name : "Unknown"); } }
  return { id: result.complaint.id };
}

export async function createProfessionalReport(clientId: number, value: Record<string, unknown>, photos: File[]) {
  const report = validateProfessionalReport(value);
  if (photos.length > 1) throw new SupportComplaintError("Joignez une seule photo.");
  const files = await supportFiles(photos);
  if (files.some((file, index) => !["image/jpeg", "image/png"].includes(file.mime) || file.mime !== photos[index].type)) {
    throw new SupportComplaintError("La preuve doit être une photo JPG ou PNG valide.");
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await prisma.$transaction(tx => storeClientComplaint(tx, clientId, null, files, report), { isolationLevel: "Serializable" });
      for (const notification of result.notifications) await emitChatEvent(notification.userId, "notification:new", { ...notification, createdAt: notification.createdAt.toISOString() });
      return result.complaint;
    } catch (error) {
      if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "P2034") throw error;
      if (attempt >= 2) throw new SupportComplaintError("Un envoi est déjà en cours. Consultez Mes signalements avant de réessayer.", 409);
    }
  }
}

export async function clientComplaintHistory(clientId: number, before?: number, selected?: number, reports = false) {
  const where = { clientId, reportReason: reports ? { not: null } : null };
  const select = {
    id: true, subject: true, message: true, status: true, response: true, createdAt: true, updatedAt: true,
    reportReason: true, reportedName: true, closedAt: true,
    informationRequests: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, message: true, reply: true, createdAt: true, repliedAt: true } },
    request: { select: { title: true, professional: { select: { name: true, businessName: true } } } },
    attachments: { select: { id: true, name: true, size: true } },
  } satisfies Prisma.ComplaintSelect;
  const items = await prisma.complaint.findMany({ where: { ...where, ...(before ? { id: { lt: before } } : {}) }, orderBy: { id: "desc" }, take: 21, select });
  const hasMore = items.length > 20;
  if (hasMore) items.pop();
  const nextCursor = hasMore ? items[items.length - 1].id : null;
  if (selected && !items.some(item => item.id === selected)) {
    const item = await prisma.complaint.findFirst({ where: { ...where, id: selected }, select });
    if (item) items.unshift(item);
  }
  return { items, nextCursor };
}

// Both dashboards filter and paginate the full history, including links to older cases.
export async function supportHistory(authorId: number) {
  const history = await clientComplaintHistory(authorId);
  while (history.nextCursor) {
    const next = await clientComplaintHistory(authorId, history.nextCursor);
    history.items.push(...next.items);
    history.nextCursor = next.nextCursor;
  }
  return history;
}
