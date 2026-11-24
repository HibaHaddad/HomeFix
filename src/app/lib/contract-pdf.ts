import "server-only";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import { loadPdfFonts } from "./receipt-pdf";
import { commissionLabel } from "@/lib/payment-allocation";
import { contractChangeNotice, contractDate, contractTerms, type ContractDrawing } from "@/lib/professional-contracts";
import { sanctionLabels, sanctionPenalty, type SanctionRuleInput } from "@/lib/sanctions";

const pageSize: [number, number] = [595.28, 841.89];
const margin = 40;
const contentWidth = pageSize[0] - 2 * margin;
const bottom = 53;
const ink = rgb(.09, .19, .15);
const muted = rgb(.28, .37, .32);
const forest = rgb(.06, .27, .21);
const emerald = rgb(.09, .40, .31);
const mint = rgb(.92, .96, .93);
const ivory = rgb(.99, .98, .96);
const peach = rgb(.99, .87, .79);
const line = rgb(.85, .90, .86);
const white = rgb(1, 1, 1);

export async function createContractPdf(data: {
  version: number; name: string; email: string; signedAt: Date; effectiveAt: Date;
  commissionBps: number; rules: SanctionRuleInput[]; clauses: string; consent: string; drawing: ContractDrawing;
}) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Contrat HomeFix TN · Version ${data.version}`);
  doc.setAuthor("HomeFix TN");
  doc.setLanguage("fr-TN");
  doc.setCreationDate(data.signedAt);
  doc.setModificationDate(data.signedAt);
  const [regular, bold] = await Promise.all((await loadPdfFonts()).map(buffer => doc.embedFont(buffer, { subset: true })));
  const version = `Version ${data.version}`;
  let page = doc.addPage(pageSize);
  let top = pageSize[1] - margin;

  function label(value: string, x: number, baseline: number, size: number, font = regular, color = ink) {
    page.drawText(value, { x, y: baseline, size, font, color });
  }

  function rule(baseline: number) {
    page.drawLine({ start: { x: margin, y: baseline }, end: { x: margin + contentWidth, y: baseline }, color: line, thickness: .7 });
  }

  function reserve(height: number) {
    if (top - height >= bottom) return;
    page = doc.addPage(pageSize);
    top = pageSize[1] - margin;
    label("HomeFix TN", margin, top - 10, 10, bold, forest);
    label(version, margin + contentWidth - bold.widthOfTextAtSize(version, 9), top - 10, 9, bold, forest);
    rule(top - 20);
    top -= 34;
  }

  function wrap(value: string, width: number, size: number, font = regular) {
    const lines: string[] = [];
    const paragraphs = value.normalize("NFC").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").split("\n");
    for (const paragraph of paragraphs) {
      let current = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = current ? `${current} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= width) {
          current = next;
          continue;
        }
        if (current) lines.push(current);
        current = "";
        if (font.widthOfTextAtSize(word, size) <= width) {
          current = word;
          continue;
        }
        for (const char of word) {
          if (font.widthOfTextAtSize(current + char, size) > width) {
            lines.push(current);
            current = "";
          }
          current += char;
        }
      }
      lines.push(current);
    }
    return lines;
  }

  function paragraph(value: string, color = ink) {
    for (const row of wrap(value, contentWidth, 10)) {
      const height = row ? 14 : 7;
      reserve(height);
      if (row) label(row, margin, top - 10, 10, regular, color);
      top -= height;
    }
  }

  function heading(title: string, followingHeight = 28) {
    reserve(21 + followingHeight);
    label(title, margin, top - 13, 13, bold, forest);
    top -= 21;
  }

  page.drawRectangle({ x: margin, y: top - 86, width: contentWidth, height: 86, color: forest });
  page.drawRectangle({ x: margin, y: top - 86, width: 4, height: 86, color: emerald });
  page.drawRectangle({ x: margin + 20, y: top - 33, width: 22, height: 22, color: emerald });
  page.drawSvgPath("M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4L14 13l-3-3 3.7-3.7Z", {
    x: margin + 23, y: top - 13, scale: .74, borderColor: peach, borderWidth: 1.7,
  });
  label("HomeFix TN", margin + 50, top - 27, 12, bold, peach);
  label("Contrat de collaboration", margin + 20, top - 63, 25, bold, white);
  const badgeWidth = bold.widthOfTextAtSize(version, 9) + 22;
  const badgeX = margin + contentWidth - badgeWidth - 18;
  page.drawRectangle({ x: badgeX, y: top - 34, width: badgeWidth, height: 20, color: peach });
  label(version, badgeX + 11, top - 27, 9, bold, forest);
  top -= 100;

  paragraph(`Professionnel : ${data.name} · ${data.email}`);
  paragraph(`Entrée en vigueur : ${contractDate(data.effectiveAt)} (Tunis)`, muted);
  top -= 11;

  const terms = contractTerms(data.commissionBps, data.rules);
  heading("Commission HomeFix TN", 62);
  page.drawRectangle({ x: margin, y: top - 62, width: contentWidth, height: 62, color: mint });
  const inset = 12;
  const trackWidth = contentWidth - 2 * inset;
  const professionalBps = 10000 - data.commissionBps;
  const professionalWidth = trackWidth * professionalBps / 10000;
  label(terms.commission, margin + inset, top - 17, 10, regular, forest);
  page.drawRectangle({ x: margin + inset, y: top - 34, width: trackWidth, height: 6, color: peach });
  if (professionalWidth > 0) {
    page.drawRectangle({ x: margin + inset, y: top - 34, width: professionalWidth, height: 6, color: emerald });
  }
  label(`Professionnel · ${commissionLabel(professionalBps)}`, margin + inset, top - 49, 9, bold, forest);
  const homeFixShare = `HomeFix · ${commissionLabel(data.commissionBps)}`;
  label(homeFixShare, margin + contentWidth - inset - bold.widthOfTextAtSize(homeFixShare, 9), top - 49, 9, bold, forest);
  top -= 74;

  const penaltyRowHeight = 20;
  heading("Pénalités", 18 + penaltyRowHeight * data.rules.length + 21);
  const thresholdX = margin + 270;
  const impactX = margin + 359;
  page.drawRectangle({ x: margin, y: top - 18, width: contentWidth, height: 18, color: peach });
  label("Règle", margin + inset, top - 12, 9, bold, forest);
  label("Seuil", thresholdX, top - 12, 9, bold, forest);
  label("Pénalité", impactX, top - 12, 9, bold, forest);
  top -= 18;
  for (const penalty of data.rules) {
    page.drawRectangle({ x: margin, y: top - penaltyRowHeight, width: contentWidth, height: penaltyRowHeight, color: ivory });
    label(sanctionLabels[penalty.id], margin + inset, top - 14, 9.5);
    if (penalty.enabled) {
      label(`${penalty.thresholdMinutes} min`, thresholdX, top - 14, 9.5, regular, muted);
      label(sanctionPenalty(penalty), impactX, top - 14, 9.5, bold);
    } else {
      label("Règle inactive", thresholdX, top - 14, 9.5, regular, muted);
    }
    top -= penaltyRowHeight;
    rule(top);
  }
  top -= 7;
  paragraph(terms.review, muted);
  top -= 10;

  heading("Obligations professionnelles");
  paragraph(data.clauses);
  top -= 10;
  heading("Évolution des conditions");
  paragraph(contractChangeNotice);
  top -= 11;

  const signatureWidth = 147;
  const signatureHeight = 66;
  const signedOn = `Signé le ${contractDate(data.signedAt)} (Tunis)`;
  const signatureTextHeight = (wrap(data.consent, contentWidth, 10).length + wrap(signedOn, contentWidth, 10).length) * 14;
  heading("Acceptation et signature", signatureTextHeight + signatureHeight + 5);
  paragraph(data.consent);
  paragraph(signedOn, muted);
  top -= 5;
  page.drawRectangle({
    x: margin, y: top - signatureHeight, width: signatureWidth + 2 * inset, height: signatureHeight,
    color: ivory, borderColor: line, borderWidth: .7,
  });
  for (const stroke of data.drawing) {
    for (let i = 1; i < stroke.length; i++) {
      const [x1, y1] = stroke[i - 1], [x2, y2] = stroke[i];
      if (x1 === x2 && y1 === y2) continue;
      page.drawLine({
        start: { x: margin + inset + x1 * signatureWidth, y: top - 6 - y1 * 54 },
        end: { x: margin + inset + x2 * signatureWidth, y: top - 6 - y2 * 54 },
        thickness: 1.4, color: forest,
      });
    }
  }
  const pages = doc.getPages();
  pages.forEach((documentPage, index) => {
    page = documentPage;
    rule(42);
    label(`HomeFix TN · ${version}`, margin, 27, 8, regular, muted);
    const pagination = `${index + 1} / ${pages.length}`;
    label(pagination, margin + contentWidth - regular.widthOfTextAtSize(pagination, 8), 27, 8, regular, muted);
  });

  return doc.save();
}
