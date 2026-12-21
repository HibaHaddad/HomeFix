import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { homeFixMarkPath } from "@/lib/homefix-mark";

const width = 595.28, height = 841.89;
export const left = 38, right = width - left, span = right - left, bottom = height - 61;
const hex = (n: number) => rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
export const navy = hex(0x101f36), deep = hex(0x081827), copper = hex(0x904722), peach = hex(0xe9a374);
export const cream = hex(0xf9f4ed), line = hex(0xe6ded5), slate = hex(0x526174), white = hex(0xffffff);
const pale = hex(0xdbe5f0);
const localTime = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long", timeStyle: "short", hourCycle: "h23", timeZone: "Africa/Tunis",
});
export const pdfDate = (date: Date) => localTime.format(date);
const dt = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
export const pdfMoney = (millimes: number) => dt.format(millimes / 1000) + " DT";

let fonts: Promise<Buffer[]> | undefined;
type Header = { title: string; reference: string; badge: string; subtitle: string; date: Date; metadata: string; copy?: boolean; simulated?: boolean };

export async function pdfLayout(header: Header) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(header.metadata);
  doc.setAuthor("HomeFix TN");
  doc.setLanguage("fr-TN");
  doc.setCreationDate(header.date);
  doc.setModificationDate(header.date);
  fonts ??= Promise.all(["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"].map(name =>
    readFile(path.join(process.cwd(), "assets", "fonts", name))));
  const [regular, bold] = await Promise.all((await fonts).map(buffer => doc.embedFont(buffer, { subset: true })));
  let page: PDFPage;
  // All layout coordinates are measured down from the top edge, in points.
  const cursor = { y: 0 };
  function text(value: string, x: number, baseline: number, size = 10, font = regular, color = navy, alignRight = false) {
    const offset = alignRight ? font.widthOfTextAtSize(value, size) : 0;
    page.drawText(value, { x: x - offset, y: height - baseline, size, font, color });
  }
  function box(x: number, y: number, w: number, h: number, color = cream, radius = 0) {
    if (!radius) return page.drawRectangle({ x, y: height - y - h, width: w, height: h, color });
    const r = Math.min(radius, w / 2, h / 2);
    page.drawSvgPath(`M${r} 0 H${w-r} Q${w} 0 ${w} ${r} V${h-r} Q${w} ${h} ${w-r} ${h} H${r} Q0 ${h} 0 ${h-r} V${r} Q0 0 ${r} 0 Z`, { x, y: height - y, color });
  }
  function stroke(x1: number, y1: number, x2: number, y2: number, color = line, thickness = .7) {
    page.drawLine({ start: { x: x1, y: height - y1 }, end: { x: x2, y: height - y2 }, thickness, color });
  }
  function lines(value: string, maxWidth = span, size = 10, font: PDFFont = regular) {
    const result: string[] = [];
    for (const paragraph of value.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").split("\n")) {
      let current = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = current ? current + " " + word : word;
        if (font.widthOfTextAtSize(next, size) <= maxWidth) { current = next; continue; }
        if (current) result.push(current);
        current = "";
        for (const char of word) {
          if (font.widthOfTextAtSize(current + char, size) > maxWidth) { result.push(current); current = ""; }
          current += char;
        }
      }
      result.push(current);
    }
    return result;
  }
  function addPage() {
    page = doc.addPage([width, height]);
    if (doc.getPageCount() > 1) {
      text("homefix", left, 44, 14, bold);
      text(header.title, right, 43, 10, bold, slate, true);
      stroke(left, 57, right, 57);
      cursor.y = 78;
      return;
    }
    box(left, 32, span, 108, navy, 12);
    box(left + 19, 47, 26, 26, hex(0x294057), 8);
    page.drawSvgPath(homeFixMarkPath, { x: left + 23, y: height - 50, scale: .82, borderColor: peach, borderWidth: 1.9 });
    text("homefix", left + 52, 66, 16, bold, white);
    const w = bold.widthOfTextAtSize(header.badge, 9) + 24;
    box(right - w - 20, 49, w, 22, peach, 11);
    text(header.badge, right - 32, 63, 9, bold, deep, true);
    text(header.title, left + 19, 103, 23, bold, white);
    text(header.subtitle, left + 20, 124, 9, regular, pale);
    text(header.reference, right - 20, 124, 9, bold, white, true);
    cursor.y = 158;
  }
  function reserve(h: number) { if (cursor.y + h > bottom) addPage(); }
  function section(title: string, number: string, keep = 32) {
    reserve(34 + keep);
    box(left, cursor.y, 27, 22, cream, 6);
    text(number, left + 7, cursor.y + 14.5, 9, bold, copper);
    text(title, left + 36, cursor.y + 16, 13, bold);
    cursor.y += 34;
  }
  function paragraph(value: string, color = navy, size = 10, font = regular) {
    const rows = lines(value, span, size, font);
    for (const [i, row] of rows.entries()) {
      const h = row ? size * 1.5 : size * .72;
      reserve(i === rows.length - 2 ? h * 2 : h);
      if (row) text(row, left, cursor.y + size, size, font, color);
      cursor.y += h;
    }
  }
  function pair(a: [string, string], b: [string, string]) {
    const w = (span - 12) / 2;
    const groups = [a, b].map(([title, value]) => ({ title, rows: lines(value, w - 28, 10.5, bold) }));
    const h = 38 + Math.max(...groups.map(g => g.rows.length)) * 15;
    reserve(h);
    groups.forEach(({ title, rows }, index) => {
      const x = left + index * (w + 12);
      box(x, cursor.y, w, h, cream, 8);
      text(title, x + 14, cursor.y + 17, 8, bold, copper);
      rows.forEach((row, i) => text(row, x + 14, cursor.y + 35 + 15 * i, 10.5, bold));
    });
    cursor.y += h + 18;
  }
  function save() {
    const pages = doc.getPages();
    pages.forEach((current, index) => {
      page = current;
      stroke(left, height - 45, right, height - 45);
      box(left, height - 46, 39, 2, peach);
      text("HomeFix TN", left, height - 26, 8.5, bold);
      const note = header.copy ? "Copie remise en forme" : header.simulated ? "Paiement simulé" : null;
      text([header.reference, header.badge, note].filter(Boolean).join("   /   "), left + 75, height - 26, 8.5, regular, slate);
      text(`Page ${index + 1} / ${pages.length}`, right, height - 26, 8.5, bold, slate, true);
    });
    return doc.save();
  }
  addPage();
  return { cursor, regular, bold, text, box, stroke, lines, addPage, reserve, section, paragraph, pair, save };
}
