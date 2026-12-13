import { DateTime } from "luxon";
import { db } from "../db";
import { notFound } from "../errors";
import { BRAND, MUTED, newDoc, toBuffer, header, kv, table, footerPageNumbers, inr, imageBuffer } from "./common";
import { reportCardData } from "../services/exams";
import type { Ctx } from "../http";
import type { Report } from "../services/reports";
import { STATUS_LABEL } from "../services/admissions";

const fmt = (d?: Date | null, f = "dd LLL yyyy") => (d ? DateTime.fromJSDate(d, { zone: "Asia/Kolkata" }).toFormat(f) : "—");
const fmtD = (d?: Date | null) => (d ? DateTime.fromJSDate(d, { zone: "utc" }).toFormat("dd LLL yyyy") : "—");

/** Fee receipt. Generated from immutable payment + receipt rows (balanceAfter snapshot). */
export async function receiptPdf(paymentId: string) {
  const p = await db.payment.findUnique({
    where: { id: paymentId },
    include: { receipt: true, invoice: { include: { items: true, student: true, feeStructure: { include: { class: true } } } } },
  });
  if (!p?.receipt) throw notFound("Receipt not available");
  const school = await db.school.findUniqueOrThrow({ where: { id: p.schoolId }, include: { settings: true } });
  const enr = await db.studentEnrollment.findFirst({ where: { studentId: p.invoice.studentId, academicYearId: p.invoice.academicYearId }, include: { section: { include: { class: true } } } });
  const doc = newDoc();
  let y = await header(doc, school, "Fee Receipt");
  const L = doc.page.margins.left, W = doc.page.width - L * 2;

  y = kv(doc, [
    ["Receipt No", p.receipt.receiptNo], ["Payment date", fmt(p.paidAt, "dd LLL yyyy, hh:mm a")],
    ["Student", `${p.invoice.student.firstName} ${p.invoice.student.lastName}`], ["Admission No", p.invoice.student.admissionNo],
    ["Class", enr ? `${enr.section.class.name} - ${enr.section.name}` : p.invoice.feeStructure?.class.name], ["Invoice No", p.invoice.invoiceNo],
    ["Payment method", p.gatewayMethod ? `Online (${p.gatewayMethod.toUpperCase()}) via Razorpay` : p.method.replace("_", " ")],
    ["Transaction ID", p.gatewayPaymentId ?? p.referenceNo ?? "—"],
  ], L, y + 6, W / 2) + 6;

  y = table(doc, [
    { label: "Fee category", width: W * 0.5 }, { label: "Amount", width: W * 0.17, align: "right" }, { label: "Discount", width: W * 0.16, align: "right" }, { label: "Net", width: W * 0.17, align: "right" },
  ], p.invoice.items.map((i) => [i.description, inr(i.amount), inr(i.discount), inr(Number(i.amount) - Number(i.discount))]), L, y);

  const rows: [string, string][] = [
    ["Invoice total", inr(p.invoice.total)],
    ["Amount received (this receipt)", inr(p.amount)],
    ["Remaining balance", inr(p.receipt.balanceAfter)],
  ];
  if (Number(p.refundedAmount) > 0) rows.push(["Refunded", inr(p.refundedAmount)]);
  y += 10;
  for (const [k, v] of rows) {
    doc.font(k.startsWith("Amount") ? "Helvetica-Bold" : "Helvetica").fontSize(10).fillColor("#0f172a").text(k, L + W * 0.45, y, { width: W * 0.35 }).text(v, L + W * 0.8, y, { width: W * 0.2, align: "right" });
    y += 16;
  }
  doc.save().roundedRect(L, y + 6, 150, 26, 6).fill(Number(p.receipt.balanceAfter) <= 0 ? "#16a34a" : "#d97706").restore();
  doc.fillColor("#fff").font("Helvetica-Bold").fontSize(10).text(Number(p.receipt.balanceAfter) <= 0 ? "PAID IN FULL" : "PARTIALLY PAID", L, y + 14, { width: 150, align: "center" });

  const sy = y + 90;
  doc.moveTo(L + W - 180, sy).lineTo(L + W, sy).lineWidth(0.7).strokeColor("#94a3b8").stroke();
  doc.fillColor(MUTED).font("Helvetica").fontSize(9).text("Authorised signatory", L + W - 180, sy + 4, { width: 180, align: "center" });
  doc.fontSize(8).text(school.settings?.receiptFooter ?? "This is a computer-generated receipt.", L, sy + 40, { width: W, align: "center" });
  footerPageNumbers(doc, `${school.name} · Receipt ${p.receipt.receiptNo}`);
  return { buffer: await toBuffer(doc), filename: `${p.receipt.receiptNo}.pdf` };
}

export async function reportCardPdf(ctx: Ctx, examinationId: string, studentId: string) {
  const d = await reportCardData(ctx, examinationId, studentId);
  const rc = d.reportCard;
  const doc = newDoc();
  let y = await header(doc, d.school, "Progress Report Card");
  const L = doc.page.margins.left, W = doc.page.width - L * 2;

  const photo = await imageBuffer(d.student.photoFileId);
  const infoW = photo ? W - 90 : W;
  if (photo) {
    doc.image(photo, L + W - 80, y + 4, { fit: [80, 96] });
    doc.rect(L + W - 80, y + 4, 80, 96).lineWidth(0.5).strokeColor("#cbd5e1").stroke();
  }
  y = kv(doc, [
    ["Student", `${d.student.firstName} ${d.student.lastName}`], ["Admission No", d.student.admissionNo],
    ["Class & Section", d.section ? `${d.section.class.name} - ${d.section.name}` : "—"], ["Roll No", d.rollNo ?? "—"],
    ["Academic year", d.year?.name], ["Examination", rc.examination.name],
    ["Date of birth", fmtD(d.student.dob)], ["Exam period", `${fmtD(rc.examination.startDate)} – ${fmtD(rc.examination.endDate)}`],
  ], L, y + 4, infoW / 2);
  y = Math.max(y, photo ? y + 4 : y) + 8;

  y = table(doc, [
    { label: "Subject", width: W * 0.34 }, { label: "Max", width: W * 0.13, align: "right" }, { label: "Pass", width: W * 0.13, align: "right" },
    { label: "Obtained", width: W * 0.15, align: "right" }, { label: "Grade", width: W * 0.12, align: "center" }, { label: "Status", width: W * 0.13, align: "center" },
  ], d.subjects.map((s) => [s.name, s.maxMarks, s.passMarks, s.absent ? "AB" : s.obtained ?? 0, s.grade, s.passed ? "Pass" : "Fail"]), L, y, { fontSize: 10 });

  y += 14;
  const boxW = W / 4 - 6;
  const boxes: [string, string][] = [
    ["Total", `${Number(rc.totalObtained)} / ${Number(rc.totalMax)}`],
    ["Percentage", `${Number(rc.percentage).toFixed(2)}%`],
    ["Grade", rc.grade],
    ["Result", rc.result + (rc.rank ? `  ·  Rank ${rc.rank}` : "")],
  ];
  boxes.forEach(([k, v], i) => {
    const x = L + i * (boxW + 8);
    doc.save().roundedRect(x, y, boxW, 44, 6).fill(i === 3 ? (rc.result === "PASS" ? "#dcfce7" : "#fee2e2") : "#eff6ff").restore();
    doc.fillColor(MUTED).font("Helvetica").fontSize(8).text(k.toUpperCase(), x, y + 8, { width: boxW, align: "center" });
    doc.fillColor(BRAND).font("Helvetica-Bold").fontSize(13).text(v, x, y + 21, { width: boxW, align: "center" });
  });
  y += 60;

  const pct = rc.attendanceTotal ? ((rc.attendancePresent / rc.attendanceTotal) * 100).toFixed(1) : "—";
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(10).text("Attendance summary", L, y);
  doc.font("Helvetica").fontSize(10).text(`Days present: ${rc.attendancePresent} of ${rc.attendanceTotal} working days (${pct}%)`, L, y + 14);
  y += 40;
  for (const [label, text] of [["Class teacher's remarks", rc.teacherRemarks], ["Principal's remarks", rc.principalRemarks]] as const) {
    doc.font("Helvetica-Bold").fontSize(10).text(label, L, y);
    doc.rect(L, y + 14, W, 40).lineWidth(0.5).strokeColor("#cbd5e1").stroke();
    doc.font("Helvetica").fontSize(10).text(text ?? "", L + 6, y + 20, { width: W - 12, height: 30 });
    y += 64;
  }
  y += 30;
  ["Class teacher", "Principal", "Parent / Guardian"].forEach((s, i) => {
    const x = L + i * (W / 3);
    doc.moveTo(x + 15, y).lineTo(x + W / 3 - 15, y).lineWidth(0.7).strokeColor("#94a3b8").stroke();
    doc.fillColor(MUTED).fontSize(9).text(s, x, y + 4, { width: W / 3, align: "center" });
  });
  footerPageNumbers(doc, `${d.school.name} · ${rc.examination.name} · ${d.student.admissionNo}`);
  return { buffer: await toBuffer(doc), filename: `ReportCard-${d.student.admissionNo}-${rc.examination.name.replace(/\W+/g, "_")}.pdf` };
}

export async function admissionFormPdf(admissionId: string, schoolId: string) {
  const a = await db.admission.findFirst({ where: { id: admissionId, schoolId }, include: { documents: true, history: { orderBy: { createdAt: "asc" } } } });
  if (!a) throw notFound();
  const school = await db.school.findUniqueOrThrow({ where: { id: schoolId } });
  const [cls, year] = await Promise.all([db.class.findUnique({ where: { id: a.applyingClassId } }), db.academicYear.findUnique({ where: { id: a.academicYearId } })]);
  const doc = newDoc();
  let y = await header(doc, school, "Admission Application Form");
  const L = doc.page.margins.left, W = doc.page.width - L * 2;
  const section = (t: string) => {
    doc.fillColor(BRAND).font("Helvetica-Bold").fontSize(11).text(t, L, y + 6);
    y = doc.y + 4;
  };
  y = kv(doc, [["Application No", a.applicationNo], ["Status", STATUS_LABEL[a.status]], ["Applying for", cls?.name], ["Academic year", year?.name], ["Submitted on", fmt(a.createdAt)]], L, y, W / 3, 3);
  section("Student details");
  y = kv(doc, [
    ["Name", `${a.studentFirstName} ${a.studentLastName}`], ["Date of birth", fmtD(a.dob)], ["Gender", a.gender], ["Nationality", a.nationality],
    ["Blood group", a.bloodGroup], ["Previous school", a.previousSchool], ["Previous class", a.previousClass],
  ], L, y, W / 3, 3);
  section("Parent / guardian details");
  y = kv(doc, [
    ["Father", a.fatherName], ["Father's occupation", a.fatherOccupation], ["Mother", a.motherName], ["Mother's occupation", a.motherOccupation],
    ["Guardian", a.guardianName], ["Primary contact", a.primaryContactName], ["Mobile", a.mobile], ["WhatsApp", a.whatsappNumber ?? a.mobile], ["Email", a.email],
  ], L, y, W / 3, 3);
  section("Residential address");
  doc.fillColor("#0f172a").font("Helvetica").fontSize(10).text(`${a.addressLine}, ${a.city}, ${a.state} - ${a.pincode}`, L, y + 2, { width: W });
  y = doc.y + 6;
  section("Documents submitted");
  y = table(doc, [{ label: "Document", width: W * 0.6 }, { label: "Verification", width: W * 0.4 }], a.documents.map((d) => [d.type.replace(/_/g, " "), d.status]), L, y);
  y += 30;
  doc.moveTo(L + W - 180, y).lineTo(L + W, y).lineWidth(0.7).strokeColor("#94a3b8").stroke();
  doc.fillColor(MUTED).fontSize(9).text("Admissions office", L + W - 180, y + 4, { width: 180, align: "center" });
  footerPageNumbers(doc, `${school.name} · ${a.applicationNo}`);
  return { buffer: await toBuffer(doc), filename: `${a.applicationNo}.pdf` };
}

/** Generic tabular report → PDF (landscape when wide). */
export async function reportPdf(schoolId: string, r: Report) {
  const school = await db.school.findUniqueOrThrow({ where: { id: schoolId } });
  const wide = r.columns.length > 8;
  const doc = newDoc({ layout: wide ? "landscape" : "portrait", margin: 30 });
  let y = await header(doc, school, r.title);
  if (r.subtitle) {
    doc.fillColor(MUTED).font("Helvetica").fontSize(9).text(r.subtitle, doc.page.margins.left, y - 6, { width: doc.page.width - 60, align: "center" });
    y += 8;
  }
  const L = doc.page.margins.left, W = doc.page.width - L * 2;
  const narrow = new Set(r.columns.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.key) || ["rollNo", "rank", "P", "A", "L", "LV"].includes(c.key)).map((c) => c.key));
  const units = r.columns.map((c) => (narrow.has(c.key) ? 0.45 : 1));
  const per = W / units.reduce((s, u) => s + u, 0);
  const cols = r.columns.map((c, i) => ({ label: c.label, width: units[i] * per, align: c.align }));
  const val = (c: Report["columns"][number], v: unknown) => (c.money && typeof v === "number" ? inr(v) : v === null || v === undefined ? "" : String(v));
  const rows = r.rows.map((row) => r.columns.map((c) => val(c, row[c.key])));
  if (r.totals) rows.push(r.columns.map((c, i) => (i === 0 ? "TOTAL" : c.key in r.totals! ? val(c, r.totals![c.key]) : "")));
  y = table(doc, cols, rows, L, y, { fontSize: wide ? 7 : 8 });
  doc.fillColor(MUTED).fontSize(8).text(`${r.rows.length} record(s) · generated ${DateTime.now().setZone("Asia/Kolkata").toFormat("dd LLL yyyy, hh:mm a")}`, L, y + 6);
  footerPageNumbers(doc, `${school.name} · ${r.title}`);
  return toBuffer(doc);
}
