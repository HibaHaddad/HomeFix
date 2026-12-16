import { adminMutation } from "@/app/lib/admin-http";
import { prisma } from "@/app/lib/prisma";
import { audit } from "@/app/lib/admin-audit";
import { adminId, adminObject, adminText, AdminActionError } from "@/lib/admin-validation";
import { complaintPriorities, complaintStatuses } from "@/lib/admin-complaint-filters";
import { supportHref, reportStatuses } from "@/lib/support-complaints";
import { emitComplaintNotification, notifyReportClient } from "@/app/lib/admin-complaints";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return adminMutation(request, async admin => {
    const id = adminId((await params).id);
    const body = adminObject(await request.json().catch(() => null), ["status", "priority", "reason", "close"]);
    const reason = adminText(body.reason, "Motif");
    const status = typeof body.status === "string" ? body.status : "";
    if (body.close !== undefined && body.close !== true) throw new AdminActionError("Action de clôture invalide.");
    if (body.priority !== undefined && !Object.keys(complaintPriorities).includes(String(body.priority))) throw new AdminActionError("Priorité invalide.");
    const notification = await prisma.$transaction(async tx => {
      const complaint = await tx.complaint.findUnique({ where: { id }, select: { status: true, priority: true, response: true, clientId: true, reportReason: true, closedAt: true, client: { select: { notificationEnabled: true, role: true } } } });
      if (!complaint) throw new AdminActionError("Réclamation introuvable.", 404);
      const report = Boolean(complaint.reportReason);
      if (!Object.hasOwn(report ? reportStatuses : complaintStatuses, status)) throw new AdminActionError("Statut invalide.");
      const decided = ["RESOLVED", "REJECTED"].includes(complaint.status);
      if (body.close) {
        if (!report || !decided || complaint.closedAt || status !== complaint.status || body.priority !== undefined) {
          throw new AdminActionError("Une décision doit être enregistrée avant de clôturer le signalement.", 409);
        }
        await tx.complaint.update({ where: { id }, data: { closedAt: new Date() } });
        await audit(tx, admin, "REPORT_CLOSED", `complaint:${id}`, reason);
        return notifyReportClient(tx, complaint, id, "Votre signalement a été clôturé.");
      }
      const priority = body.priority === undefined ? complaint.priority : String(body.priority);
      const statusChanged = complaint.status !== status;
      if (!statusChanged && complaint.priority === priority) throw new AdminActionError("Aucun changement à enregistrer.", 409);
      if (report && (decided || complaint.closedAt)) throw new AdminActionError("La décision a déjà été enregistrée.", 409);
      if (report && statusChanged && ["RESOLVED", "REJECTED"].includes(status) && complaint.status !== "IN_PROGRESS") {
        throw new AdminActionError("Passez le signalement en cours d’examen avant d’enregistrer une décision.", 409);
      }
      if (statusChanged && ["RESOLVED", "REJECTED", "CLOSED"].includes(status) && !complaint.response?.trim()) {
        throw new AdminActionError(report ? "Envoyez une réponse au client avant d’enregistrer la décision." : "Envoyez une réponse au client avant de clôturer ou résoudre la réclamation.", 409);
      }
      await tx.complaint.update({ where: { id }, data: { status, priority } });
      if (complaint.priority !== priority) await audit(tx, admin, "COMPLAINT_PRIORITY", `complaint:${id}`, reason, { previous: complaint.priority, priority });
      if (statusChanged) {
        await audit(tx, admin, "COMPLAINT_STATUS", `complaint:${id}`, reason, { previous: complaint.status, status });
        if (!report && !complaint.client.notificationEnabled) return null;
        if (report) return notifyReportClient(tx, complaint, id, `Votre signalement a changé de statut · ${reportStatuses[status as keyof typeof reportStatuses]}`);
        await tx.clientNotification.create({ data: { userId: complaint.clientId, title: "Le suivi de votre réclamation a été mis à jour", type: "INFO", href: supportHref(id, complaint.client.role) } });
      }
      return null;
    }, { isolationLevel: "Serializable" });
    await emitComplaintNotification(notification);
    return Response.json({ ok: true });
  });
}
