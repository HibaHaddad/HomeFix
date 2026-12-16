import { submitComplaint } from "@/app/lib/support-http";
import { getClient } from "@/app/lib/client-access";
import { clientComplaintHistory } from "@/app/lib/client-complaints";

export async function GET(request: Request) {
  const client = await getClient();
  if (!client) return Response.json({ error: "Connexion client requise." }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const cursor = query.get("before");
  if (cursor !== null && (!/^\d+$/.test(cursor) || !Number.isSafeInteger(Number(cursor)) || Number(cursor) < 1 || Number(cursor) > 2147483647)) return Response.json({ error: "Pagination invalide." }, { status: 400 });
  return Response.json(await clientComplaintHistory(client.id, cursor ? Number(cursor) : undefined, undefined, query.get("type") === "report"), { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  return submitComplaint(request, false);
}
