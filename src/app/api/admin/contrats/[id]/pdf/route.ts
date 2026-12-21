import { contractDownload, signedDocument } from "@/app/lib/contract-download";
import { requireAdmin } from "@/app/lib/admin-access";
import { prisma } from "@/app/lib/prisma";
import { adminId } from "@/lib/admin-validation";

export async function GET(request: Request, { params }: RouteContext<"/api/admin/contrats/[id]/pdf">) {
  const access = await requireAdmin();
  if ("error" in access) return access.error;

  let id: number;
  try { id = adminId((await params).id); }
  catch { return new Response(null, { status: 404 }); }
  const document = await prisma.contractSignature.findUnique({
    where: { id },
    select: signedDocument,
  });
  if (!document) return new Response(null, { status: 404 });
  return contractDownload(request, document, "inline");
}
