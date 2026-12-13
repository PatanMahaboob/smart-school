import PDFDocument from "pdfkit";
import { db } from "../db";
import { readObject } from "../storage";

export const BRAND = "#1e3a8a";
export const MUTED = "#64748b";

export function newDoc(opts: PDFKit.PDFDocumentOptions = {}) {
  return new PDFDocument({ size: "A4", margin: 40, bufferPages: true, ...opts });
}

export function toBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

export async function imageBuffer(fileId?: string | null) {
  if (!fileId) return null;
  const f = await db.fileObject.findUnique({ where: { id: fileId } });
  if (!f || !["image/png", "image/jpeg"].includes(f.mimeType)) return null;
  try {
    return await readObject(f.storageKey);
  } catch {
    return null;
  }
}

/** Branded letterhead: logo (if uploaded), school name, address and contacts. Returns y after header. */
export async function header(doc: PDFKit.PDFDocument, school: { name: string; address?: string | null; city?: string | null; state?: string | null; pincode?: string | null; phone?: string | null; email?: string | null; logoFileId?: string | null }, title: string) {
  const top = doc.page.margins.top;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const logo = await imageBuffer(school.logoFileId);
  if (logo) doc.image(logo, left, top, { fit: [56, 56] });
  else {
    doc.save().roundedRect(left, top, 56, 56, 10).fill(BRAND);
    doc.fillColor("#fff").font("Helvetica-Bold").fontSize(22).text(school.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(""), left, top + 17, { width: 56, align: "center" });
    doc.restore();
  }
  doc.fillColor(BRAND).font("Helvetica-Bold").fontSize(18).text(school.name, left + 70, top + 4, { width: width - 70 });
  doc.fillColor(MUTED).font("Helvetica").fontSize(9)
    .text([school.address, school.city, school.state, school.pincode].filter(Boolean).join(", "), left + 70, doc.y + 2, { width: width - 70 })
    .text([school.phone && `Phone: ${school.phone}`, school.email && `Email: ${school.email}`].filter(Boolean).join("   "), { width: width - 70 });
  const y = Math.max(doc.y, top + 60) + 8;
  doc.moveTo(left, y).lineTo(left + width, y).lineWidth(2).strokeColor(BRAND).stroke();
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(13).text(title.toUpperCase(), left, y + 10, { width, align: "center", characterSpacing: 1 });
  return doc.y + 10;
}

export function kv(doc: PDFKit.PDFDocument, pairs: [string, string | number | null | undefined][], x: number, y: number, colWidth: number, cols = 2) {
  let maxY = y;
  pairs.forEach(([k, v], i) => {
    const cx = x + (i % cols) * colWidth;
    const cy = y + Math.floor(i / cols) * 30;
    doc.fillColor(MUTED).font("Helvetica").fontSize(8).text(k.toUpperCase(), cx, cy, { width: colWidth - 10 });
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(10).text(String(v ?? "—"), cx, cy + 10, { width: colWidth - 10 });
    maxY = Math.max(maxY, cy + 30);
  });
  return maxY;
}

export interface PdfCol { label: string; width: number; align?: "left" | "right" | "center" }

export function table(doc: PDFKit.PDFDocument, cols: PdfCol[], rows: (string | number)[][], x: number, y: number, opts: { fontSize?: number; zebra?: boolean } = {}) {
  const fs = opts.fontSize ?? 9;
  const rowH = fs + 10;
  const totalW = cols.reduce((s, c) => s + c.width, 0);
  const drawHead = (yy: number) => {
    doc.save().rect(x, yy, totalW, rowH).fill(BRAND).restore();
    let cx = x;
    for (const c of cols) {
      doc.fillColor("#fff").font("Helvetica-Bold").fontSize(fs).text(c.label, cx + 4, yy + 5, { width: c.width - 8, align: c.align ?? "left", lineBreak: false, ellipsis: true });
      cx += c.width;
    }
    return yy + rowH;
  };
  y = drawHead(y);
  rows.forEach((r, i) => {
    if (y + rowH > doc.page.height - doc.page.margins.bottom - 20) {
      doc.addPage();
      y = drawHead(doc.page.margins.top);
    }
    if (opts.zebra !== false && i % 2 === 1) doc.save().rect(x, y, totalW, rowH).fill("#f1f5f9").restore();
    let cx = x;
    r.forEach((cell, j) => {
      const c = cols[j];
      doc.fillColor("#0f172a").font("Helvetica").fontSize(fs).text(String(cell ?? ""), cx + 4, y + 5, { width: c.width - 8, align: c.align ?? "left", lineBreak: false, ellipsis: true });
      cx += c.width;
    });
    y += rowH;
  });
  doc.rect(x, y - rowH * (rows.length + 1), totalW, rowH * (rows.length + 1)).lineWidth(0.5).strokeColor("#cbd5e1");
  return y;
}

export function footerPageNumbers(doc: PDFKit.PDFDocument, text: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.height - 30;
    const left = doc.page.margins.left;
    const w = doc.page.width - left - doc.page.margins.right;
    // Temporarily drop the bottom margin so writing in the footer doesn't add a page.
    const m = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.fillColor(MUTED).font("Helvetica").fontSize(7).text(`${text}   ·   Page ${i - range.start + 1} of ${range.count}`, left, bottom, { width: w, align: "center" });
    doc.page.margins.bottom = m;
  }
}

export const inr = (n: number | string | { toString(): string }) =>
  "Rs. " + Number(n.toString()).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
