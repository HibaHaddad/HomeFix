import "server-only";
import { commissionLabel } from "@/lib/payment-allocation";
import { bottom, copper, cream, left, navy, peach, pdfDate, pdfLayout, pdfMoney, right, slate, span, white } from "./pdf-layout";

type Receipt = {
  id: number;
  title: string;
  client: string;
  professional: string;
  address: string;
  details: string;
  createdAt: Date;
  paidAt: Date | null;
  receiptNumber: string | null;
  totalMillimes: number;
  paidMillimes: number;
  testPaid: boolean;
  paymentReference?: string | null;
  paymentStatus?: string;
  allocation?: { grossMillimes: number; commissionBps: number; commissionMillimes: number; professionalMillimes: number; refundedMillimes: number; refundedCommissionMillimes: number; refundedProfessionalMillimes: number };
};

export async function createReceiptPdf(receipt: Receipt) {
  const allocation = receipt.allocation;
  const status = receipt.paymentStatus === "REFUNDED" ? "Remboursé"
    : receipt.paymentStatus === "PARTIALLY_REFUNDED" ? "Partiellement remboursé" : "Payé";
  // Some historical receipts used the payment intent as their receipt number.
  const number = receipt.receiptNumber?.trim();
  const receiptNumber = number && number !== receipt.paymentReference && !/^pi_/i.test(number) ? number : null;
  const reference = receiptNumber && /^[A-Za-z0-9_-]{1,28}$/.test(receiptNumber)
    ? receiptNumber : `Facture n° ${receipt.id}`;
  const pdf = await pdfLayout({
    title: "Reçu de paiement", reference, badge: status,
    subtitle: `Émis le ${pdfDate(receipt.createdAt)} (Tunis)`,
    simulated: receipt.testPaid,
    date: receipt.createdAt, metadata: `Reçu de paiement HomeFix TN · ${receipt.id}`,
  });
  const { cursor, box, text, regular, bold, reserve, paragraph } = pdf;
  pdf.pair(["CLIENT", receipt.client], ["PROFESSIONNEL", receipt.professional]);
  pdf.section("Intervention", "01");
  paragraph(receipt.title, navy, 12, bold);
  if (receipt.address) {
    cursor.y += 6;
    paragraph(receipt.address, slate);
  }
  cursor.y += 20;

  function tableHeader() {
    box(left, cursor.y, span, 28, navy, 5);
    text("PRESTATION", left + 14, cursor.y + 18, 8.5, bold, white);
    text("MONTANT", right - 14, cursor.y + 18, 8.5, bold, white, true);
    cursor.y += 28;
  }
  const details = pdf.lines(receipt.details || receipt.title, span - 166);
  reserve(28 + 22 + Math.min(3, details.length) * 15);
  tableHeader();
  for (let start = 0; start < details.length;) {
    const count = Math.min(details.length - start, Math.floor((bottom - cursor.y - 22) / 15));
    if (count < 1) { pdf.addPage(); tableHeader(); continue; }
    box(left, cursor.y, span, 22 + count * 15, cream);
    details.slice(start, start + count).forEach((row, i) =>
      text(row, left + 14, cursor.y + 21 + i * 15));
    if (!start) text(pdfMoney(receipt.totalMillimes), right - 14, cursor.y + 21, 10, bold, navy, true);
    cursor.y += 22 + count * 15;
    start += count;
  }
  cursor.y += 20;

  const amounts: [string, number][] = [];
  if (allocation) {
    amounts.push(["Montant initial", allocation.grossMillimes],
      [`Commission HomeFix TN (${commissionLabel(allocation.commissionBps)})`, allocation.commissionMillimes]);
    if (allocation.refundedMillimes) {
      amounts.push(["Remboursements client", allocation.refundedMillimes],
        ["Commission annulée", allocation.refundedCommissionMillimes]);
    }
    amounts.push(["Revenu net reçu", allocation.professionalMillimes - allocation.refundedProfessionalMillimes]);
  }
  const metadata = [
    receipt.paidAt && `Réglé le ${pdfDate(receipt.paidAt)} (Tunis)`,
    receiptNumber && receiptNumber !== reference && `Référence du reçu : ${receiptNumber}`,
  ].filter((row): row is string => Boolean(row));
  pdf.section("Paiement", "02", 80 + amounts.length * 24 + metadata.reduce((h, row) => h + pdf.lines(row, span, 9).length * 13.5, 0));
  box(left, cursor.y, span, 60, navy, 9);
  box(left + 15, cursor.y + 18, 3, 24, peach);
  text("Montant total payé", left + 30, cursor.y + 34, 12, bold, white);
  text(pdfMoney(receipt.paidMillimes), right - 17, cursor.y + 38, 21, bold, peach, true);
  cursor.y += 69;
  amounts.forEach(([name, amount], i) => {
    const net = i === amounts.length - 1;
    if (net) box(left, cursor.y, span, 24, cream, 4);
    text(name, left + 14, cursor.y + 16, 10, net ? bold : regular, net ? copper : slate);
    text(pdfMoney(amount), right - 14, cursor.y + 16, 10, bold, net ? copper : navy, true);
    cursor.y += 24;
  });
  cursor.y += 11;
  metadata.forEach(row => paragraph(row, slate, 9));
  return pdf.save();
}
