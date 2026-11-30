import { getClient } from "@/app/lib/client-access";
import { prisma } from "@/app/lib/prisma";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { reportCanReceiveInformation } from "@/lib/support-complaints";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!hasAllowedRequestOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const client = await getClient();
  if (!client) return Response.json({ error: "Connexion client requise." }, { status: 401 });
  const rawId = (await params).id;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : 0;
  if (id < 1 || id > 2147483647) return Response.json({ error: "Signalement introuvable." }, { status: 404 });
  if (Number(request.headers.get("content-length")) > 16000) return Response.json({ error: "Réponse trop volumineuse." }, { status: 413 });
  const body = await request.json().catch(() => null);
  const questionId = body?.questionId;
  const reply = typeof body?.reply === "string" ? body.reply.trim() : "";
  if (!Number.isInteger(questionId) || questionId < 1 || questionId > 2147483647 || !reply || reply.length > 3000) {
    return Response.json({ error: "Saisissez une réponse de 1 à 3 000 caractères." }, { status: 400 });
  }
  try {
    return await prisma.$transaction(async tx => {
      const question = await tx.complaintInformationRequest.findFirst({
        where: { id: questionId, complaintId: id, complaint: { clientId: client.id, reportReason: { not: null } } },
        select: { reply: true, complaint: { select: { status: true, closedAt: true } } },
      });
      if (!question) return Response.json({ error: "Demande d’informations introuvable." }, { status: 404 });
      if (question.reply || !reportCanReceiveInformation(question.complaint.status, question.complaint.closedAt)) {
        return Response.json({ error: "Cette demande n’accepte plus de réponse." }, { status: 409 });
      }
      await tx.complaintInformationRequest.update({ where: { id: questionId }, data: { reply, repliedAt: new Date() } });
      const admins = await tx.user.findMany({ where: { role: "ADMIN", isSuspended: false, notificationEnabled: true }, select: { id: true } });
      if (admins.length) await tx.clientNotification.createMany({ data: admins.map(admin => ({
        userId: admin.id, title: "Un client a complété son signalement.", type: "INFO", href: `/admin/signalements/${id}`,
      })) });
      return Response.json({ reply });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
      return Response.json({ error: "Le signalement a évolué. Actualisez la page avant de réessayer." }, { status: 409 });
    }
    console.error("[Reports] Client information reply failed", error);
    return Response.json({ error: "Envoi indisponible. Réessayez dans un instant." }, { status: 503 });
  }
}
