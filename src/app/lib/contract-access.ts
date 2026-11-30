import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./prisma";
import { contractGatePath } from "@/lib/professional-contracts";

export const approvedProfessional = { role: "PROFESSIONAL", status: "APPROVED", isSuspended: false } as const;
type ContractDb = Pick<Prisma.TransactionClient, "contractVersion" | "contractSignature">;

export function contractInForce(db: Pick<Prisma.TransactionClient, "contractVersion"> = prisma, now = new Date()) {
  return db.contractVersion.findFirst({ where: { effectiveAt: { lte: now } }, orderBy: { id: "desc" } });
}

export async function requiredContract(professionalId: number, db: ContractDb = prisma, now = new Date()) {
  const version = await db.contractVersion.findFirst({
    where: { effectiveAt: { lte: now } }, orderBy: { id: "desc" },
    select: { id: true, signatures: { where: { professionalId }, select: { id: true } } },
  });
  return version && { id: version.id, signed: version.signatures.length !== 0 };
}

export async function signedContractVersion(professionalId: number, db: ContractDb = prisma) {
  const current = await requiredContract(professionalId, db);
  return current?.signed ? current.id : null;
}

export function contractRequiredResponse() {
  return Response.json({ error: "Signez votre contrat HomeFix pour accéder à cette fonctionnalité.", code: "CONTRACT_REQUIRED", href: contractGatePath }, { status: 403 });
}
