import "server-only";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { getClient } from "./client-access";
import { workflowErrorResponse } from "./workflow-response";
import { mutateWorkspace } from "./workspace-mutations";

export async function clientWorkspaceMutation(request: Request, profileId?: string) {
  if (!hasAllowedRequestOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const client = await getClient();
  if (!client) return Response.json({ error: "Connexion client requise." }, { status: 401 });
  if (Number(request.headers.get("content-length") || 0) > 20000) return Response.json({ error: "Requête trop volumineuse." }, { status: 413 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Requête invalide." }, { status: 400 });

  let mutation = body;
  if (profileId !== undefined) {
    mutation = { action: "review.create", professionalId: profileId, rating: body.rating, comment: body.comment };
  } else if (body.action === "review.create" && body.professionalId === undefined && body.requestId === undefined) {
    // An older profile form may omit the professional ID in its JSON body.
    const referrer = request.headers.get("referer");
    if (referrer) {
      try {
        const from = new URL(referrer);
        const site = new URL(process.env.APP_ORIGIN || request.url);
        if (from.origin === site.origin) {
          const id = /^\/dashboard\/professionnels\/(\d+)\/?$/.exec(from.pathname)?.[1];
          if (id) mutation = { ...body, professionalId: id };
        }
      } catch { /* An invalid referrer cannot identify a professional. */ }
    }
  }

  try { return Response.json(await mutateWorkspace({ id: client.id, role: "CLIENT" }, mutation)); }
  catch (error) { return workflowErrorResponse(error); }
}
