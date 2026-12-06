import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { getSession } from "@/app/lib/session";
import { uploadAttachment } from "@/app/lib/chat-attachments";

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ error: "Demande introuvable." }, { status: 404 });
  return uploadAttachment(request, session.userId);
}
