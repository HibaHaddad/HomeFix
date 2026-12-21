import "server-only";
import { createHash } from "node:crypto";
import { commissionLabel } from "@/lib/payment-allocation";
import { contractChangeNotice, contractTerms, type ContractDrawing } from "@/lib/professional-contracts";
import { sanctionLabels, sanctionPenalty, type SanctionRuleInput } from "@/lib/sanctions";
import { bottom, copper, cream, left, line, navy, peach, pdfDate, pdfLayout, right, slate, span, white } from "./pdf-layout";

// Keep the archived terms fingerprint independent of the PDF layout.
export function contractTermsHash(version: number, effectiveAt: Date, commissionBps: number, rules: SanctionRuleInput[], clauses: string, consent: string) {
  return createHash("sha256").update(JSON.stringify([version, effectiveAt.toISOString(), commissionBps, rules, clauses, contractChangeNotice, consent])).digest("hex");
}

export async function createContractPdf(data: {
  version: number; professionalId: number; name: string; email: string; signedAt: Date; effectiveAt: Date;
  commissionBps: number; rules: SanctionRuleInput[]; clauses: string; consent: string; drawing: ContractDrawing;
  copy?: boolean;
}) {
  // The professional/version pair is unique and already known before archiving.
  const reference = `HF-C${data.version}-P${data.professionalId}`;
  const pdf = await pdfLayout({
    title: "Contrat de collaboration", reference, badge: `Version ${data.version}`, copy: data.copy,
    subtitle: data.copy ? "Copie remise en forme · Original signé conservé par HomeFix TN" : "Document signé · HomeFix TN",
    date: data.signedAt, metadata: `Contrat HomeFix TN · Version ${data.version}${data.copy ? " · Copie" : ""}`,
  });
  const { cursor, box, text, stroke, section, regular, bold, paragraph } = pdf;
  pdf.pair(["PROFESSIONNEL", data.name], ["ADRESSE E-MAIL", data.email]);
  paragraph(`Entrée en vigueur le ${pdfDate(data.effectiveAt)} (Tunis)`, slate);
  cursor.y += 22;

  const terms = contractTerms(data.commissionBps, data.rules);
  section("Commission HomeFix TN", "01", 86);
  const share = 10000 - data.commissionBps;
  const y = cursor.y;
  box(left, y, span, 83, cream, 9);
  text(terms.commission, left + 16, y + 21, 10);
  box(left + 16, y + 35, span - 32, 8, peach);
  if (share > 0) box(left + 16, y + 35, (span - 32) * share / 10000, 8, navy);
  text(`Professionnel   ${commissionLabel(share)}`, left + 16, y + 65, 10, bold);
  text(`HomeFix   ${commissionLabel(data.commissionBps)}`, right - 16, y + 65, 10, bold, copper, true);
  cursor.y += 106;

  section("Pénalités", "02", 30 + 34 * data.rules.length);
  box(left, cursor.y, span, 28, navy, 5);
  text("RÈGLE", left + 14, cursor.y + 18, 8.5, bold, white);
  text("SEUIL", left + 260, cursor.y + 18, 8.5, bold, white);
  text("PÉNALITÉ", right - 14, cursor.y + 18, 8.5, bold, white, true);
  cursor.y += 28;
  data.rules.forEach((rule, i) => {
    if (i % 2 === 0) box(left, cursor.y, span, 34, cream);
    text(sanctionLabels[rule.id], left + 14, cursor.y + 21);
    text(rule.enabled ? `${rule.thresholdMinutes} min` : "Règle inactive", left + 260, cursor.y + 21, 10, regular, slate);
    text(rule.enabled ? sanctionPenalty(rule) : "—", right - 14, cursor.y + 21, 10, bold, copper, true);
    cursor.y += 34;
  });
  cursor.y += 14;
  paragraph(terms.review, slate);
  cursor.y += 22;

  const names = pdf.lines(data.name, span - 211, 11, bold);
  const blockHeight = Math.max(86, 63 + names.length * 15);
  const noticeHeight = pdf.lines(contractChangeNotice).length * 15;
  const acceptanceHeight = pdf.lines(data.consent).length * 15 + 12 + blockHeight;
  // Keep short clauses, notice and signature together instead of isolating the signature.
  const remaining = 3 * 34 + 18 + 21 + pdf.lines(data.clauses).length * 15 + noticeHeight + acceptanceHeight;
  if (remaining <= bottom - 78) pdf.reserve(remaining);
  section("Obligations professionnelles", "03");
  paragraph(data.clauses);
  cursor.y += 18;
  section("Évolution des conditions", "04", noticeHeight);
  paragraph(contractChangeNotice);
  cursor.y += 21;

  section("Acceptation et signature", "05", acceptanceHeight);
  paragraph(data.consent);
  cursor.y += 12;
  pdf.reserve(blockHeight);
  box(left, cursor.y, span, blockHeight, cream, 9);
  text("SIGNATAIRE", left + 16, cursor.y + 20, 8, bold, copper);
  names.forEach((name, i) => text(name, left + 16, cursor.y + 40 + i * 15, 11, bold));
  text(`Signé le ${pdfDate(data.signedAt)} (Tunis)`, left + 16, cursor.y + blockHeight - 16, 9, regular, slate);
  const top = cursor.y + blockHeight / 2 - 27;
  box(right - 177, top - 6, 165, 66, white, 6);
  stroke(right - 168, top + 55, right - 21, top + 55, line);
  for (const path of data.drawing) {
    for (let i = 1; i < path.length; i++) {
      const [x1, y1] = path[i - 1], [x2, y2] = path[i];
      if (x1 !== x2 || y1 !== y2) {
        stroke(right - 168 + x1 * 147, top + y1 * 54, right - 168 + x2 * 147, top + y2 * 54, navy, 1.4);
      }
    }
  }
  return pdf.save();
}
