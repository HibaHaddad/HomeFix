import { getSessionClaims } from "@/app/lib/session";
import { getChatActor } from "@/app/lib/chat-access";
import { issueChatToken } from "@/app/lib/chat-auth";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site" || !hasAllowedRequestOrigin(request)) {
    return Response.json({ error: "Origine non autorisée." }, { status: 403, headers });
  }
  const session = await getSessionClaims();
  if (!session) return Response.json({ error: "Connexion requise." }, { status: 401, headers });
  const actor = await getChatActor(session.userId);
  const purpose = new URL(request.url).searchParams.get("purpose") === "upload" ? "upload" : "connect";
  if (!actor || (purpose === "upload" && actor.role === "ADMIN")) {
    return Response.json({ error: "Accès au chat refusé." }, { status: 403, headers });
  }
  return Response.json({ token: await issueChatToken(actor.id, session.expiresAt, purpose) }, { headers });
}
