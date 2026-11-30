import { createHash } from "node:crypto";
import { getSession } from "@/app/lib/session";
import { prisma } from "@/app/lib/prisma";
import { approvedProfessional } from "@/app/lib/contract-access";
import { createContractPdf } from "@/app/lib/contract-pdf";
import { validateContractDrawing } from "@/lib/professional-contracts";
import { validateSanctionRules } from "@/lib/sanctions";

export async function GET(_request: Request, { params }: RouteContext<"/api/professionnel/contrats/[id]/pdf">) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) return new Response(null, { status: 404 });
  const document = await prisma.contractSignature.findFirst({
    where: { id: Number(id), professionalId: session.userId, professional: approvedProfessional },
    select: {
      versionId: true,
      signedAt: true,
      signerName: true,
      signerEmail: true,
      consent: true,
      drawing: true,
      version: { select: { effectiveAt: true, commissionBps: true, penaltyRules: true, clauses: true } },
    },
  });
  if (!document) return new Response(null, { status: 404 });

  const { effectiveAt, commissionBps, penaltyRules, clauses } = document.version;
  const pdf = await createContractPdf({
    version: document.versionId,
    name: document.signerName,
    email: document.signerEmail,
    signedAt: document.signedAt,
    effectiveAt,
    commissionBps,
    rules: validateSanctionRules(penaltyRules).sort((a, b) => a.id.localeCompare(b.id)),
    clauses,
    consent: document.consent,
    drawing: validateContractDrawing(document.drawing),
  });
  return new Response(new Uint8Array(pdf), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="homefix-contrat-v${document.versionId}.pdf"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ETag: `"${createHash("sha256").update(pdf).digest("hex")}"`,
  } });
}
