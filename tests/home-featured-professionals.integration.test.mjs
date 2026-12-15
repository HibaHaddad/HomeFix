import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
registerHooks({
  resolve(specifier, context, next) {
    return specifier === "server-only"
      ? { url: "data:text/javascript,export{}", shortCircuit: true }
      : next(specifier, context);
  },
});

const { prisma } = await import("../src/app/lib/prisma.ts");
const { featuredProfessionals, featuredProfessionalPhoto } = await import("../src/app/lib/featured-professionals.ts");

test("homepage picks one visible professional per specialty from work completed and net accounting", async () => {
  const rollback = new Error("Rollback homepage fixtures");
  const label = `Classement ${crypto.randomUUID()}`;
  await assert.rejects(prisma.$transaction(async tx => {
    const category = await tx.serviceCategory.create({ data: { name: label, normalizedName: label.toLowerCase(), aliases: [label + " ancien"] } });
    const other = await tx.serviceCategory.create({ data: { name: label + " autre", normalizedName: label.toLowerCase() + " autre" } });
    const inactive = await tx.serviceCategory.create({
      data: { name: label + " inactive", normalizedName: label.toLowerCase() + " inactive", isActive: false },
    });

    const account = (name, fields = {}) => tx.user.create({
      data: { name, email: `${crypto.randomUUID()}@example.invalid`, password: "fixture", ...fields },
    });
    const client = await account("Client");
    const professional = (name, fields = {}) => account(name, {
      role: "PROFESSIONAL", status: "APPROVED", termsAccepted: true, categoryId: category.id, ...fields,
    });
    const a = await professional("A");
    const photoBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPZkAAAAASUVORK5CYII=", "base64");
    const photo = { profilePhoto: photoBytes, profilePhotoMime: "image/png" };
    const b = await professional("B", { categoryId: null, specialty: label + " ancien", ...photo });
    const c = await professional("C");
    const hidden = await professional("Masqué", { isSuspended: true, ...photo });
    const disabled = await professional("Catégorie inactive", { categoryId: inactive.id });
    await professional("Privé", { categoryId: other.id, isPublic: false });
    const first = await professional("Premier", { categoryId: other.id, ...photo });
    await professional("Deuxième", { categoryId: other.id });

    async function interventions(professional, count, fields = {}) {
      const data = { clientId: client.id, professionalId: professional.id, categoryId: category.id, category: label,
        kind: "INTERVENTION", status: "COMPLETED", message: "Fixture", ...fields };
      return tx.serviceRequest.createManyAndReturn({ data: Array.from({ length: count }, () => data) });
    }

    async function payment(request, amount, professionalNet) {
      const quote = await tx.quote.create({
        data: { requestId: request.id, amountMillimes: amount, status: "ACCEPTED", details: "Fixture", validUntil: new Date() },
      });
      const invoice = await tx.clientInvoice.create({ data: { quoteId: quote.id, totalMillimes: amount, depositMillimes: 0 } });
      return tx.checkoutPayment.create({
        data: {
          invoiceId: invoice.id, amountMillimes: amount, livemode: false, status: "SUCCEEDED",
          paymentIntentId: `pi_${crypto.randomUUID()}`, merchantAccountId: "fixture", merchantCountry: "TN",
          allocation: { create: { professionalId: request.professionalId, grossMillimes: amount,
            commissionBps: 1000, commissionMillimes: amount - professionalNet, professionalMillimes: professionalNet } },
        },
      });
    }

    const [aRequest] = await interventions(a, 5);
    const [bRequest] = await interventions(b, 4, { categoryId: null, category: label + " ancien" });
    const [cRequest] = await interventions(c, 3);
    await interventions(b, 10, { categoryId: other.id });
    await interventions(b, 10, { kind: "MESSAGE" });
    await interventions(b, 10, { status: "CANCELLED" });
    await interventions(hidden, 30);
    await interventions(disabled, 15, { categoryId: inactive.id });

    await payment(aRequest, 10000, 9000);
    const bPayment = await payment(bRequest, 50000, 45000);
    await payment(cRequest, 30000, 27000);

    const cards = await featuredProfessionals(tx);
    assert.deepEqual(cards.filter(card => card.specialty === label), [
      { id: b.id, name: "B", specialty: label, serviceCity: null, completed: 4, hasPhoto: true },
    ]);
    assert.ok(!cards.some(card => card.specialty === inactive.name));
    assert.deepEqual(cards.filter(card => card.specialty === other.name), [
      { id: first.id, name: "Premier", specialty: other.name, serviceCity: null, completed: 0, hasPhoto: true },
    ]);
    assert.equal((await featuredProfessionalPhoto(first.id, tx))?.mime, "image/png");
    const featuredPhoto = await featuredProfessionalPhoto(b.id, tx);
    assert.equal(featuredPhoto?.mime, "image/png");
    assert.deepEqual(Buffer.from(featuredPhoto.bytes), photoBytes);
    assert.equal(await featuredProfessionalPhoto(hidden.id, tx), undefined);

    await tx.paymentAllocation.update({
      where: { paymentId: bPayment.id },
      data: { refundedMillimes: 50000, refundedProfessionalMillimes: 45000, refundedCommissionMillimes: 5000 },
    });
    await tx.checkoutPayment.update({ where: { id: bPayment.id }, data: { status: "REFUNDED" } });
    const newWinner = (await featuredProfessionals(tx)).find(card => card.specialty === label);
    assert.equal(newWinner?.id, a.id);
    assert.equal(newWinner.hasPhoto, false);
    assert.equal(await featuredProfessionalPhoto(a.id, tx), undefined);
    assert.equal(await featuredProfessionalPhoto(b.id, tx), undefined);

    throw rollback;
  }, { timeout: 30000 }), error => error === rollback);
  assert.equal(await prisma.serviceCategory.count({ where: { name: { startsWith: label } } }), 0);
});
