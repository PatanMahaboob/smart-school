import ExcelJS from "exceljs";
import type { Report } from "./services/reports";

export async function reportXlsx(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Smart School";
  const ws = wb.addWorksheet(r.title.slice(0, 31));
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  if (r.subtitle) ws.addRow([r.subtitle]).font = { italic: true, color: { argb: "FF64748B" } };
  ws.addRow([]);
  const head = ws.addRow(r.columns.map((c) => c.label));
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }));
  for (const row of r.rows) ws.addRow(r.columns.map((c) => row[c.key] ?? ""));
  if (r.totals) {
    const t = ws.addRow(r.columns.map((c, i) => (i === 0 ? "TOTAL" : r.totals![c.key] ?? "")));
    t.font = { bold: true };
  }
  r.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.min(40, Math.max(8, c.label.length + 4, ...r.rows.slice(0, 200).map((x) => String(x[c.key] ?? "").length + 2)));
    if (c.money) col.numFmt = "₹#,##0.00";
    if (c.align === "right") col.alignment = { horizontal: "right" };
  });
  ws.views = [{ state: "frozen", ySplit: head.number }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function fileResponse(buf: Buffer, filename: string, type: string, inline = false) {
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename.replace(/[^\w.\-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
