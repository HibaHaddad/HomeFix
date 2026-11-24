import assert from "node:assert/strict";

export async function acceptCurrentContract(prisma, base, headers) {
  const { id } = await prisma.contractVersion.findFirstOrThrow({
    where: { effectiveAt: { lte: new Date() } }, orderBy: { id: "desc" }, select: { id: true },
  });
  const response = await fetch(base + "/api/professionnel/contrats/signature", {
    method: "POST", headers: { ...headers, Origin: new URL(base).origin, "Content-Type": "application/json" },
    body: JSON.stringify({ versionId: id, accepted: true, drawing: [[[0.1, 0.5], [0.4, 0.2], [0.7, 0.7]]] }),
  });
  assert.equal(response.status, 201, await response.text());
}

export async function assignFixtureServiceCategory(prisma, professionalId) {
  const category = await prisma.serviceCategory.findFirstOrThrow({ where: { isActive: true }, select: { id: true, name: true } });
  await prisma.user.update({ where: { id: professionalId }, data: { categoryId: category.id, specialty: category.name } });
}
