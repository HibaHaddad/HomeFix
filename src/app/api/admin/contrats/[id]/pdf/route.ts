import { requireAdmin } from "@/app/lib/admin-access";
import { prisma } from "@/app/lib/prisma";
import { adminId } from "@/lib/admin-validation";

export async function GET(_request: Request, { params }: RouteContext<"/api/admin/contrats/[id]/pdf">) {
  const access = await requireAdmin();
  if ("error" in access) return access.error;

  let id: number;
  try { id = adminId((await params).id); }
  catch { return new Response(null, { status: 404 }); }
  const signature = await prisma.contractSignature.findUnique({
    where: { id },
    select: { versionId: true, pdf: true, pdfHash: true },
  });
  if (!signature) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(signature.pdf), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="homefix-contrat-v${signature.versionId}-${id}.pdf"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ETag: `"${signature.pdfHash}"`,
  } });
}
