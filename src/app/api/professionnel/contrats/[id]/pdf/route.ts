import { contractDownload, signedDocument } from "@/app/lib/contract-download";
import { getSession } from "@/app/lib/session";
import { prisma } from "@/app/lib/prisma";
import { approvedProfessional } from "@/app/lib/contract-access";

export async function GET(request: Request, { params }: RouteContext<"/api/professionnel/contrats/[id]/pdf">) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) return new Response(null, { status: 404 });
  const document = await prisma.contractSignature.findFirst({
    where: { id: Number(id), professionalId: session.userId, professional: approvedProfessional },
    select: signedDocument,
  });
  if (!document) return new Response(null, { status: 404 });
  return contractDownload(request, document, "attachment");
}
