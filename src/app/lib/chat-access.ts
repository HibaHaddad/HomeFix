import { prisma } from "./prisma";
import { signedContractVersion } from "./contract-access";

export async function getChatActor(userId: number) {
  const actor = await prisma.user.findFirst({
    where: { id: userId, isSuspended: false, OR: [
      { role: "CLIENT", status: "ACTIVE" }, { role: "PROFESSIONAL", status: "APPROVED" }, { role: "ADMIN" },
    ] },
    select: { id: true, role: true },
  });
  if (actor?.role === "PROFESSIONAL" && !await signedContractVersion(actor.id)) return null;
  return actor;
}
