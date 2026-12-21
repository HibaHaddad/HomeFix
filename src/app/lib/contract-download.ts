import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { validateContractDrawing } from "@/lib/professional-contracts";
import { validateSanctionRules } from "@/lib/sanctions";
import { contractTermsHash, createContractPdf } from "./contract-pdf";

export const signedDocument = {
  id: true, professionalId: true, versionId: true, signedAt: true, signerName: true,
  signerEmail: true, consent: true, drawing: true, termsHash: true, pdf: true,
  version: { select: { effectiveAt: true, commissionBps: true, penaltyRules: true, clauses: true } },
} satisfies Prisma.ContractSignatureSelect;

type SignedDocument = Prisma.ContractSignatureGetPayload<{ select: typeof signedDocument }>;

async function formattedCopy(document: SignedDocument) {
  const { effectiveAt, commissionBps, penaltyRules, clauses } = document.version;
  const { versionId, professionalId, consent, signedAt } = document;
  let rules, drawing;
  try {
    rules = validateSanctionRules(penaltyRules).sort((a, b) => a.id.localeCompare(b.id));
    drawing = validateContractDrawing(document.drawing);
  } catch {
    // A legacy record without reproducible terms or strokes must remain readable.
    return null;
  }
  if (contractTermsHash(versionId, effectiveAt, commissionBps, rules, clauses, consent) !== document.termsHash) return null;
  return createContractPdf({
    version: versionId, professionalId, name: document.signerName, email: document.signerEmail,
    signedAt, effectiveAt, commissionBps, rules, clauses, consent, drawing, copy: true,
  });
}

export async function contractDownload(request: Request, document: SignedDocument, disposition: "inline" | "attachment") {
  const original = new URL(request.url).searchParams.get("original") === "1";
  const copy = original ? null : await formattedCopy(document);
  const bytes = copy ?? document.pdf;
  const file = `homefix-contrat-v${document.versionId}-${document.id}-${copy ? "copie" : "original"}.pdf`;
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `${disposition}; filename="${file}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ETag: `"${createHash("sha256").update(bytes).digest("hex")}"`,
  } });
}
