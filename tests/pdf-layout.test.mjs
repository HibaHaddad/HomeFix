import { test } from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";

registerHooks({ resolve(id, context, next) {
  return id === "server-only" ? { url: "data:text/javascript,export{}", shortCircuit: true } : next(id, context);
} });
const { pdfDate, pdfMoney } = await import("../src/app/lib/pdf-layout.ts");
const { contractDownload } = await import("../src/app/lib/contract-download.ts");
const { contractConsent, contractChangeNotice } = await import("../src/lib/professional-contracts.ts");
const { createReceiptPdf } = await import("../src/app/lib/receipt-pdf.ts");
const date = new Date("2026-12-18T16:02:00Z");

test("PDF : heure de Tunis en 24 h et millimes", () => {
  assert.match(pdfDate(date), /18 décembre 2026 à 17:02/);
  assert.equal(pdfMoney(5001), "5,001 DT");
  assert.equal(pdfMoney(0), "0,000 DT");
});

test("Contrat : copie A4, original inchangé et repli si les conditions ne concordent plus", async () => {
  const archived = await PDFDocument.create();
  archived.addPage();
  const pdf = await archived.save();
  const penaltyRules = [
    { id: "LATE", enabled: true, thresholdMinutes: 30, amountMillimes: 0, ratingHundredths: 100 },
    { id: "NO_SHOW", enabled: false, thresholdMinutes: 0, amountMillimes: 15000, ratingHundredths: 0 },
    { id: "UNPERFORMED", enabled: true, thresholdMinutes: 0, amountMillimes: 20000, ratingHundredths: 0 },
  ];
  const clauses = "Obligations et conditions de démonstration.\n".repeat(120);
  const termsHash = createHash("sha256").update(JSON.stringify([
    3, date.toISOString(), 1250, penaltyRules, clauses, contractChangeNotice, contractConsent,
  ])).digest("hex");
  const document = {
    id: 1, versionId: 3, professionalId: 2, signerName: "Test", signerEmail: "test@example.test",
    signedAt: date, consent: contractConsent, termsHash, pdf, drawing: [[[0, 0], [.5, 1], [1, .3]]],
    version: { effectiveAt: date, commissionBps: 1250, penaltyRules, clauses },
  };
  async function download(query = "") {
    const res = await contractDownload(new Request("http://localhost/contrat" + query), document, "inline");
    return new Uint8Array(await res.arrayBuffer());
  }
  const copy = await PDFDocument.load(await download());
  assert.match(copy.getTitle(), /Version 3 · Copie/);
  assert.ok(copy.getPageCount() > 2);
  for (const page of copy.getPages()) assert.deepEqual(page.getSize(), { width: 595.28, height: 841.89 });
  assert.deepEqual(await download("?original=1"), pdf);
  document.version.commissionBps = 100;
  assert.deepEqual(await download(), pdf);
});

test("Reçu : détails multilignes, mots longs et référence absente", async () => {
  const bytes = await createReceiptPdf({
    id: 2, client: "Élodie", professional: "Atelier de démonstration", address: "",
    title: "Dépannage", details: "Détail\n".repeat(95) + "é".repeat(500), createdAt: date,
    paidAt: null, receiptNumber: null, testPaid: false, totalMillimes: 20000, paidMillimes: 20000,
  });
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 3);
  for (const page of pdf.getPages()) assert.deepEqual(page.getSize(), { width: 595.28, height: 841.89 });
});
