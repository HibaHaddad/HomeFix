import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { registerHooks } from "node:module";
import bcrypt from "bcrypt";
import { SignJWT } from "jose";
import { PDFDocument } from "pdf-lib";
import nextEnv from "@next/env";
import { prisma } from "../src/app/lib/prisma.ts";
import { requiredContract } from "../src/app/lib/contract-access.ts";

registerHooks({ resolve(specifier, context, next) {
  return specifier === "server-only" ? { url: "data:text/javascript,export{}", shortCircuit: true } : next(specifier, context);
} });
const { allocatePayment } = await import("../src/app/lib/payment-accounting.ts");
nextEnv.loadEnvConfig(process.cwd(), true);
const base = process.env.ADMIN_TEST_URL;
const schema = process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).searchParams.get("schema");

test("approval, signature, effective dates and immutable intervention conditions", {
  timeout: 180_000, skip: !base || !/^contract_qa_[a-z0-9_]+$/.test(schema ?? ""),
}, async () => {
  const drawing = [[[0.1, 0.5], [0.25, 0.2], [0.4, 0.7], [0.7, 0.3]]];
  const signaturePath = "/api/professionnel/contrats/signature";
  const marker = `Contrats QA ${crypto.randomUUID()}`;
  const password = "contract-qa-fixture";
  const category = await prisma.serviceCategory.findFirstOrThrow({ where: { isActive: true } });

  async function account(role, status = "ACTIVE") {
    const user = await prisma.user.create({ data: {
      role, status, name: marker + " " + role, email: `${crypto.randomUUID()}@example.invalid`,
      password: await bcrypt.hash(password, 4),
      ...(role === "PROFESSIONAL" ? {
        termsAccepted: true, businessName: marker, categoryId: category.id, specialty: category.name,
        experience: "3 ans", serviceCity: "Tunis", coveredAreas: "Tunis",
      } : {}),
    } });
    const token = await new SignJWT({ userId: user.id }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("10m").sign(new TextEncoder().encode(process.env.JWT_SECRET));
    return { ...user, headers: { Cookie: `session=${token}`, Origin: base } };
  }
  const request = (path, actor, body, method = body ? "POST" : "GET") => fetch(base + path, {
    method, redirect: "manual", headers: { ...actor?.headers, Origin: base, ...(body && { "Content-Type": "application/json" }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  async function expectJson(path, actor, body, expected, method) {
    const response = await request(path, actor, body, method);
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    return data;
  }
  const accept = (versionId, accepted = true, trace = drawing) => ({ versionId, accepted, drawing: trace });

  try {
    const admin = await account("ADMIN"), client = await account("CLIENT"), pending = await account("PROFESSIONAL", "PENDING_VERIFICATION");
    const first = await prisma.contractVersion.findFirstOrThrow({ orderBy: { id: "desc" } });
    await expectJson(signaturePath, pending, accept(first.id), 403);
    await expectJson(signaturePath, client, accept(first.id), 403);
    await expectJson("/api/login", null, { email: pending.email, password }, 403);
    await expectJson(`/api/admin/professionnels/${pending.id}/decision`, admin, { decision: "APPROVED" }, 200);
    const login = await request("/api/login", null, { email: pending.email, password });
    assert.equal(login.status, 200);
    const pro = { ...pending, headers: { Cookie: login.headers.getSetCookie()[0].split(";")[0], Origin: base } };
    const blocked = await request("/professionnel/tableau-de-bord", pro);
    assert.equal(blocked.status, 307);
    assert.equal(new URL(blocked.headers.get("location"), base).pathname, "/contrat-professionnel");
    assert.equal((await expectJson("/api/interactions", pro, undefined, 403)).code, "CONTRACT_REQUIRED");
    const gate = await request("/contrat-professionnel", pro);
    assert.equal(gate.status, 200);
    assert.match(await gate.text(), /Obligations professionnelles/);
    await expectJson(signaturePath, pro, accept(first.id, false), 400);
    await expectJson(signaturePath, pro, accept(first.id, true, []), 400);
    const signature = await expectJson(signaturePath, pro, accept(first.id), 201);
    assert.equal((await expectJson(signaturePath, pro, accept(first.id), 201)).id, signature.id);
    const pdfPath = `/api/professionnel/contrats/${signature.id}/pdf`;
    assert.equal((await request(pdfPath, client)).status, 404);
    const legacyPdf = await PDFDocument.create();
    legacyPdf.addPage().drawText("Ancienne presentation HomeFix TN");
    const archivedPdf = await legacyPdf.save();
    const archivedHash = createHash("sha256").update(archivedPdf).digest("hex");
    await prisma.contractSignature.update({
      where: { id: signature.id }, data: { pdf: archivedPdf, pdfHash: archivedHash },
    });
    const adminPdfPath = `/api/admin/contrats/${signature.id}/pdf`;
    assert.equal((await request(adminPdfPath)).status, 401);
    assert.equal((await request(adminPdfPath, client)).status, 403);
    assert.equal((await request(adminPdfPath, pro)).status, 403);
    assert.equal((await request("/api/admin/contrats/invalid/pdf", admin)).status, 404);
    const originalPath = adminPdfPath + "?original=1";
    assert.equal((await request(originalPath, client)).status, 403);
    assert.equal((await request(pdfPath + "?original=1", client)).status, 404);
    const adminPdf = await request(originalPath, admin);
    assert.equal(adminPdf.status, 200);
    assert.equal(adminPdf.headers.get("content-type"), "application/pdf");
    assert.match(adminPdf.headers.get("content-disposition"), /^inline;/);
    assert.equal(adminPdf.headers.get("cache-control"), "private, no-store");
    assert.equal(adminPdf.headers.get("etag"), `"${archivedHash}"`);
    assert.deepEqual(Buffer.from(await adminPdf.arrayBuffer()), Buffer.from(archivedPdf));
    const pdf = await request(pdfPath, pro);
    assert.equal(pdf.headers.get("content-type"), "application/pdf");
    const original = Buffer.from(await pdf.arrayBuffer());
    assert.notDeepEqual(original, Buffer.from(archivedPdf));
    assert.equal(pdf.headers.get("etag"), `"${createHash("sha256").update(original).digest("hex")}"`);
    assert.deepEqual(Buffer.from(await (await request(adminPdfPath, admin)).arrayBuffer()), original);
    assert.deepEqual(Buffer.from(await (await request(pdfPath + "?original=1", pro)).arrayBuffer()), Buffer.from(archivedPdf));
    const archive = await prisma.contractSignature.findUniqueOrThrow({
      where: { id: signature.id }, select: { pdf: true, pdfHash: true },
    });
    assert.deepEqual(Buffer.from(archive.pdf), Buffer.from(archivedPdf));
    assert.equal(archive.pdfHash, archivedHash);
    assert.ok((await PDFDocument.load(original)).getPageCount() > 0);
    assert.equal((await request("/professionnel/contrats", pro)).status, 200);
    assert.equal((await request("/api/interactions", pro)).status, 200);

    async function intervention(day) {
      const startsAt = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + day * 86_400_000);
      const slot = await prisma.availabilitySlot.create({ data: { professionalId: pro.id, startsAt, endsAt: new Date(+startsAt + 3_600_000) } });
      const result = await expectJson("/api/client/espace", client, {
        action: "request.create", professionalId: pro.id, source: "PROFILE", slotId: slot.id,
        message: "Intervention à vérifier selon les conditions du contrat.", address: "Adresse de test à Tunis",
      }, 200);
      return prisma.serviceRequest.findUniqueOrThrow({ where: { id: result.id } });
    }
    const oldRequest = await intervention(1);
    assert.equal(oldRequest.contractVersionId, first.id);
    const lateThreshold = first.penaltyRules.find(rule => rule.id === "LATE").thresholdMinutes;
    const updatedRules = first.penaltyRules.map(rule => rule.id === "LATE" ? { ...rule, thresholdMinutes: lateThreshold + 30 } : rule);
    const effectiveDate = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const publication = { basedOn: first.id, clauses: first.clauses + "\n\nClause de test pour la prochaine version.", effectiveDate };
    const commissionBps = first.commissionBps + 100;
    await expectJson("/api/admin/contrats", client, publication, 403);
    await expectJson("/api/admin/contrats", admin, { ...publication, rules: updatedRules }, 400);
    await expectJson("/api/admin/contrats", admin, { ...publication, commissionBps }, 400);
    const future = await expectJson("/api/admin/contrats", admin, publication, 200);
    const rulesUpdate = await expectJson("/api/admin/sanctions/rules", admin, { rules: updatedRules }, 200, "PUT");
    assert.ok(rulesUpdate.versionId > future.id);
    const commissionUpdate = await expectJson("/api/admin/settings", admin, { key: "PAYMENT_COMMISSION", value: { commissionBps } }, 200, "PUT");
    assert.ok(commissionUpdate.versionId > rulesUpdate.versionId);
    const scheduled = await prisma.contractVersion.findUniqueOrThrow({ where: { id: commissionUpdate.versionId } });
    assert.equal(scheduled.effectiveAt.toISOString(), future.effectiveAt);
    assert.equal(scheduled.penaltyRules.find(rule => rule.id === "LATE").thresholdMinutes, lateThreshold + 30);
    assert.equal(scheduled.commissionBps, commissionBps);
    assert.equal((await request("/api/interactions", pro)).status, 200);
    const futureTime = new Date(scheduled.effectiveAt.getTime() + 1000);
    assert.deepEqual(await requiredContract(pro.id, prisma, futureTime), { id: scheduled.id, signed: false });
    await expectJson(signaturePath, pro, accept(scheduled.id), 201);
    assert.deepEqual(await requiredContract(pro.id, prisma, futureTime), { id: scheduled.id, signed: true });
    assert.equal((await intervention(2)).contractVersionId, first.id);

    const current = await expectJson("/api/admin/contrats", admin, { ...publication, basedOn: scheduled.id, effectiveDate: "" }, 200);
    await expectJson("/api/admin/contrats", admin, publication, 409);
    assert.ok(await prisma.clientNotification.findFirst({ where: { userId: pro.id, href: "/contrat-professionnel", title: { contains: `Version ${current.id}` } } }));
    assert.equal((await expectJson("/api/interactions", pro, undefined, 403)).code, "CONTRACT_REQUIRED");
    assert.deepEqual(Buffer.from(await (await request(pdfPath, pro)).arrayBuffer()), original);
    const currentSignature = await expectJson(signaturePath, pro, accept(current.id), 201);
    const newRequest = await intervention(3);
    assert.equal(newRequest.contractVersionId, current.id);
    assert.equal((await prisma.serviceRequest.findUniqueOrThrow({ where: { id: oldRequest.id } })).contractVersionId, first.id);
    const [second, third] = await Promise.all([account("PROFESSIONAL", "APPROVED"), account("PROFESSIONAL", "APPROVED")]);
    const [firstSubmission, duplicateSubmission] = await Promise.all([
      expectJson(signaturePath, second, accept(current.id), 201),
      expectJson(signaturePath, second, accept(current.id), 201),
      expectJson(signaturePath, third, accept(current.id), 201),
    ]);
    assert.equal(firstSubmission.id, duplicateSubmission.id);

    for (const [intervention, bps] of [[oldRequest, first.commissionBps], [newRequest, commissionBps]]) {
      const quote = await prisma.quote.create({ data: { requestId: intervention.id, amountMillimes: 100_000, details: marker, validUntil: new Date(Date.now() + 86_400_000) } });
      const invoice = await prisma.clientInvoice.create({ data: { quoteId: quote.id, totalMillimes: 100_000, depositMillimes: 0 } });
      const payment = await prisma.checkoutPayment.create({ data: {
        invoiceId: invoice.id, amountMillimes: 100_000, currency: "eur", merchantAccountId: "acct_contract_fixture", merchantCountry: "FR", livemode: false,
      } });
      const allocation = await prisma.$transaction(tx => allocatePayment(tx, payment, pro.id));
      assert.equal(allocation.commissionBps, bps);
    }
    const lateMinutes = lateThreshold + 15;
    for (const [index, intervention] of [oldRequest, newRequest].entries()) {
      const startsAt = new Date(Date.now() - (lateMinutes + 130 + index * 70) * 60_000);
      await prisma.booking.update({ where: { requestId: intervention.id }, data: { startsAt, endsAt: new Date(+startsAt + 3_600_000), status: "CONFIRMED" } });
      await prisma.requestEvent.create({ data: {
        requestId: intervention.id, actorId: pro.id, description: marker, status: "IN_PROGRESS", createdAt: new Date(+startsAt + lateMinutes * 60_000),
      } });
    }
    await expectJson("/api/admin/sanctions/detect", admin, {}, 200);
    assert.ok(await prisma.professionalSanction.findFirst({ where: { requestId: oldRequest.id, ruleId: "LATE", status: "PENDING" } }));
    assert.equal(await prisma.professionalSanction.count({ where: { requestId: newRequest.id, ruleId: "LATE" } }), 0);

    const adminPage = await request(`/admin/contrats?version=${current.id}`, admin);
    assert.equal(adminPage.status, 200);
    const adminHtml = await adminPage.text();
    assert.match(adminHtml, /Signé/);
    assert.ok(adminHtml.includes(`/api/admin/contrats/${currentSignature.id}/pdf`));
    assert.doesNotMatch(adminHtml, /name="percent"|Retard supérieur à \(minutes\)/);
    assert.deepEqual(Buffer.from(await (await request(originalPath, admin)).arrayBuffer()), Buffer.from(archivedPdf));
    const history = await request("/professionnel/contrats", pro);
    assert.match(await history.text(), new RegExp(`/api/professionnel/contrats/${signature.id}/pdf`));
  } finally {
    await prisma.$disconnect();
  }
});
