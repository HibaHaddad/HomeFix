import { getSession } from "@/app/lib/session";
import { readContractBody, signContract } from "@/app/lib/professional-contracts";
import { AdminActionError } from "@/lib/admin-validation";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return Response.json({ error: "Origine non autorisée." }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ error: "Connexion requise." }, { status: 401 });
  try {
    const signature = await signContract(session.userId, await readContractBody(request, 140_000));
    return Response.json({ id: signature.id }, { status: 201 });
  } catch (error) {
    if (error instanceof AdminActionError) return Response.json({ error: error.message }, { status: error.status });
    if (typeof error === "object" && error !== null && "code" in error && (error.code === "P2002" || error.code === "P2034")) {
      return Response.json({ error: "La version ou votre signature a changé. Actualisez la page." }, { status: 409 });
    }
    console.error("[Contrats] Signature", error);
    return Response.json({ error: "Signature indisponible. Réessayez dans un instant." }, { status: 503 });
  }
}
