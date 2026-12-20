import "server-only";
import { getClient } from "./client-access";
import { getSession } from "./session";
import { approvedProfessional, signedContractVersion } from "./contract-access";
import { prisma } from "./prisma";
import { id as validId } from "@/lib/client-domain";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { createClientComplaint, createProfessionalReport, supportFiles } from "./client-complaints";
import { SupportComplaintError, SUPPORT_TOTAL_LIMIT } from "@/lib/support-complaints";

async function supportAuthor(professional: boolean) {
  if (!professional) return getClient();
  const session = await getSession();
  if (!session) return null;
  const user = await prisma.user.findFirst({ where: { id: session.userId, ...approvedProfessional }, select: { id: true } });
  return user && await signedContractVersion(user.id) ? user : null;
}

export async function submitComplaint(request: Request, professional: boolean) {
  if (!hasAllowedRequestOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const client = await supportAuthor(professional);
  if (!client) return Response.json({ error: "Connexion requise." }, { status: 401 });
  try {
    const max = SUPPORT_TOTAL_LIMIT + 64000;
    if (Number(request.headers.get("content-length") || 0) > max) throw new SupportComplaintError("La demande dépasse la taille autorisée.", 413);
    if (!request.headers.get("content-type")?.startsWith("multipart/form-data")) throw new SupportComplaintError("Format de formulaire invalide.", 415);
    const reader = request.body?.getReader();
    if (!reader) throw new SupportComplaintError("Formulaire manquant.");
    const chunks: Uint8Array<ArrayBuffer>[] = []; let size = 0;
    while (true) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.byteLength; if (size > max) { await reader.cancel(); throw new SupportComplaintError("La demande dépasse la taille autorisée.", 413); } chunks.push(new Uint8Array(chunk.value)); }
    const form = await new Request(request.url, { method: "POST", headers: { "Content-Type": request.headers.get("content-type")! }, body: new Blob(chunks) }).formData().catch(() => null);
    if (!form) throw new SupportComplaintError("Formulaire invalide.");
    const input: Record<string, string> = {}; const files: File[] = [];
    for (const [key, value] of form.entries()) {
      if (key === "files" && value instanceof File) { if (value.name || value.size) files.push(value); continue; }
      if (!["type", "category", "requestId", "subject", "message", "professionalId", "reportReason"].includes(key) || typeof value !== "string" || Object.hasOwn(input, key)) throw new SupportComplaintError("Champs non autorisés.");
      input[key] = value;
    }
    if (professional && input.type === "report") throw new SupportComplaintError("Type de demande invalide.");
    const complaint = input.type === "report"
      ? await createProfessionalReport(client.id, input, files)
      : await createClientComplaint(client.id, input, await supportFiles(files), professional, request.headers.get("Idempotency-Key"));
    return Response.json({ ok: true, id: complaint.id }, { status: 201 });
  } catch (error) {
    if (error instanceof SupportComplaintError) return Response.json({ error: error.message }, { status: error.status });
    console.error("[Support] submission failed", error instanceof Error ? error.name : "Unknown");
    return Response.json({ error: "Votre demande n’a pas pu être envoyée. Réessayez dans un instant." }, { status: 503 });
  }
}

export async function downloadAttachment(professional: boolean, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const client = await supportAuthor(professional);
  if (!client) return new Response(null, { status: 401 });
  let id: number, fileId: number;
  try { const values = await params; id = validId(values.id); fileId = validId(values.fileId); } catch { return new Response(null, { status: 404 }); }
  const file = await prisma.complaintAttachment.findFirst({ where: { id: fileId, complaintId: id, complaint: { clientId: client.id, ...(professional && { reportReason: null }) } } });
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.data), { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox; default-src 'none'" } });
}
