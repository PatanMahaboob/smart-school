import { Prisma } from "@prisma/client";
import { DateTime } from "luxon";
import { db } from "../db";
import { badRequest, forbidden } from "../errors";
import { hasPermission, type Ctx } from "../http";
import { monthlySectionReport, dailySummary, studentSummary } from "./attendance";
import { dateOnly } from "../school";
import type { PermissionKey } from "@/lib/permissions";

export interface Column { key: string; label: string; align?: "left" | "right"; money?: boolean }
export interface Report { title: string; subtitle?: string; columns: Column[]; rows: Record<string, unknown>[]; totals?: Record<string, unknown> }
type Filters = Record<string, string | undefined>;

const d = (x?: string) => (x ? dateOnly(x) : undefined);
const fmt = (x: Date | null | undefined) => (x ? DateTime.fromJSDate(x, { zone: "utc" }).toFormat("dd-LL-yyyy") : "");

async function sectionLabel(sectionId?: string) {
  if (!sectionId) return "";
  const s = await db.section.findUnique({ where: { id: sectionId }, include: { class: true } });
  return s ? `${s.class.name} - ${s.name}` : "";
}

export const REPORTS: Record<string, { label: string; permission: PermissionKey[]; filters: string[]; run: (ctx: Ctx, f: Filters) => Promise<Report> }> = {
  "fee-collection": {
    label: "Fee collection",
    permission: ["fees.read", "reports.read"],
    filters: ["from", "to", "classId", "method"],
    async run(ctx, f) {
      const where: Prisma.PaymentWhereInput = {
        schoolId: ctx.schoolId, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"] },
        paidAt: { gte: d(f.from), lte: f.to ? new Date(d(f.to)!.getTime() + 864e5 - 1) : undefined },
        method: (f.method as Prisma.PaymentWhereInput["method"]) || undefined,
        invoice: f.classId ? { feeStructure: { classId: f.classId } } : undefined,
      };
      const rows = await db.payment.findMany({ where, orderBy: { paidAt: "asc" }, include: { receipt: true, invoice: { include: { student: true, feeStructure: { include: { class: true } } } } } });
      const out = rows.map((p) => ({
        date: fmt(p.paidAt), receiptNo: p.receipt?.receiptNo, invoiceNo: p.invoice.invoiceNo, student: `${p.invoice.student.firstName} ${p.invoice.student.lastName}`,
        admissionNo: p.invoice.student.admissionNo, className: p.invoice.feeStructure?.class.name ?? "", method: p.gatewayMethod ? `${p.method} (${p.gatewayMethod})` : p.method,
        reference: p.gatewayPaymentId ?? p.referenceNo ?? "", amount: Number(p.amount), refunded: Number(p.refundedAmount),
      }));
      return {
        title: "Fee Collection Report", subtitle: `${f.from ?? "start"} to ${f.to ?? "today"}`,
        columns: [
          { key: "date", label: "Date" }, { key: "receiptNo", label: "Receipt" }, { key: "invoiceNo", label: "Invoice" }, { key: "student", label: "Student" },
          { key: "admissionNo", label: "Adm. No" }, { key: "className", label: "Class" }, { key: "method", label: "Method" }, { key: "reference", label: "Txn / Ref" },
          { key: "amount", label: "Amount", align: "right", money: true }, { key: "refunded", label: "Refunded", align: "right", money: true },
        ],
        rows: out,
        totals: { amount: out.reduce((s, r) => s + r.amount, 0), refunded: out.reduce((s, r) => s + r.refunded, 0) },
      };
    },
  },
  "fee-outstanding": {
    label: "Outstanding fees",
    permission: ["fees.read", "reports.read"],
    filters: ["classId", "sectionId", "status", "overdueOnly"],
    async run(ctx, f) {
      const rows = await db.studentInvoice.findMany({
        where: {
          schoolId: ctx.schoolId, status: f.status ? (f.status as "UNPAID" | "PARTIAL") : { in: ["UNPAID", "PARTIAL"] },
          dueDate: f.overdueOnly === "1" ? { lt: new Date() } : undefined,
          feeStructure: f.classId ? { classId: f.classId } : undefined,
          student: f.sectionId ? { enrollments: { some: { sectionId: f.sectionId } } } : undefined,
        },
        orderBy: { dueDate: "asc" },
        include: { student: { include: { parents: { where: { isPrimary: true }, include: { parent: true } } } }, feeStructure: { include: { class: true } } },
      });
      const out = rows.map((i) => ({
        invoiceNo: i.invoiceNo, student: `${i.student.firstName} ${i.student.lastName}`, admissionNo: i.student.admissionNo, className: i.feeStructure?.class.name ?? "",
        title: i.title, dueDate: fmt(i.dueDate), parentPhone: i.student.parents[0]?.parent.phone ?? "", total: Number(i.total), paid: Number(i.amountPaid),
        balance: Number(i.total) - Number(i.amountPaid), status: i.status,
      }));
      return {
        title: "Outstanding Fees Report",
        columns: [
          { key: "invoiceNo", label: "Invoice" }, { key: "student", label: "Student" }, { key: "admissionNo", label: "Adm. No" }, { key: "className", label: "Class" },
          { key: "title", label: "Fee" }, { key: "dueDate", label: "Due" }, { key: "parentPhone", label: "Parent phone" },
          { key: "total", label: "Total", align: "right", money: true }, { key: "paid", label: "Paid", align: "right", money: true }, { key: "balance", label: "Balance", align: "right", money: true },
        ],
        rows: out,
        totals: { total: out.reduce((s, r) => s + r.total, 0), paid: out.reduce((s, r) => s + r.paid, 0), balance: out.reduce((s, r) => s + r.balance, 0) },
      };
    },
  },
  "attendance-monthly": {
    label: "Monthly attendance (section)",
    permission: ["attendance.manage", "reports.read", "attendance.mark"],
    filters: ["sectionId", "month"],
    async run(ctx, f) {
      if (!f.sectionId || !f.month) throw badRequest("Section and month are required");
      const r = await monthlySectionReport(ctx, f.sectionId, f.month);
      return {
        title: "Monthly Attendance", subtitle: `${await sectionLabel(f.sectionId)} · ${f.month}`,
        columns: [
          { key: "rollNo", label: "Roll" }, { key: "name", label: "Student" }, { key: "admissionNo", label: "Adm. No" },
          ...r.days.map((day) => ({ key: day, label: day.slice(8) })),
          { key: "present", label: "P", align: "right" as const }, { key: "absent", label: "A", align: "right" as const }, { key: "late", label: "L", align: "right" as const },
          { key: "leave", label: "LV", align: "right" as const }, { key: "percentage", label: "%", align: "right" as const },
        ],
        rows: r.rows.map((x) => ({ ...x, ...Object.fromEntries(Object.entries(x.byDay).map(([k, v]) => [k, v === "PRESENT" ? "P" : v === "ABSENT" ? "A" : v === "LATE" ? "L" : "LV"])) })),
      };
    },
  },
  "attendance-daily": {
    label: "Daily attendance & absentees",
    permission: ["attendance.manage", "reports.read"],
    filters: ["date"],
    async run(ctx, f) {
      const date = d(f.date) ?? dateOnly(new Date());
      const r = await dailySummary(ctx, date);
      return {
        title: "Daily Attendance Summary", subtitle: fmt(date),
        columns: [
          { key: "name", label: "Class / Section" }, { key: "enrolled", label: "Enrolled", align: "right" }, { key: "marked", label: "Marked", align: "right" },
          { key: "present", label: "Present", align: "right" }, { key: "absent", label: "Absent", align: "right" }, { key: "late", label: "Late", align: "right" },
          { key: "leave", label: "Leave", align: "right" }, { key: "percentage", label: "%", align: "right" },
        ],
        rows: r.bySection,
      };
    },
  },
  absentees: {
    label: "Absentees & late arrivals",
    permission: ["attendance.manage", "reports.read"],
    filters: ["from", "to", "status"],
    async run(ctx, f) {
      const rows = await db.attendance.findMany({
        where: { schoolId: ctx.schoolId, status: f.status === "LATE" ? "LATE" : "ABSENT", date: { gte: d(f.from) ?? dateOnly(new Date()), lte: d(f.to) ?? dateOnly(new Date()) } },
        include: { student: { include: { enrollments: { include: { section: { include: { class: true } } } }, parents: { where: { isPrimary: true }, include: { parent: true } } } } },
        orderBy: [{ date: "desc" }],
      });
      return {
        title: f.status === "LATE" ? "Late Arrivals" : "Absentee Report", subtitle: `${f.from ?? "today"} to ${f.to ?? "today"}`,
        columns: [{ key: "date", label: "Date" }, { key: "student", label: "Student" }, { key: "admissionNo", label: "Adm. No" }, { key: "section", label: "Class" }, { key: "parentPhone", label: "Parent phone" }, { key: "remark", label: "Remark" }],
        rows: rows.map((a) => {
          const e = a.student.enrollments.find((x) => x.sectionId === a.sectionId);
          return { date: fmt(a.date), student: `${a.student.firstName} ${a.student.lastName}`, admissionNo: a.student.admissionNo, section: e ? `${e.section.class.name} - ${e.section.name}` : "", parentPhone: a.student.parents[0]?.parent.phone ?? "", remark: a.remark ?? "" };
        }),
      };
    },
  },
  "attendance-student": {
    label: "Student attendance summary",
    permission: ["attendance.manage", "reports.read"],
    filters: ["classId", "sectionId", "from", "to"],
    async run(ctx, f) {
      const enr = await db.studentEnrollment.findMany({
        where: { schoolId: ctx.schoolId, sectionId: f.sectionId || undefined, section: f.classId ? { classId: f.classId } : undefined, academicYear: { isCurrent: true } },
        include: { student: true, section: { include: { class: true } } },
        orderBy: [{ section: { class: { numericLevel: "asc" } } }, { rollNo: "asc" }],
      });
      const rows = [];
      for (const e of enr) {
        const s = await studentSummary(e.studentId, d(f.from), d(f.to));
        rows.push({ section: `${e.section.class.name} - ${e.section.name}`, rollNo: e.rollNo, student: `${e.student.firstName} ${e.student.lastName}`, admissionNo: e.student.admissionNo, ...s });
      }
      return {
        title: "Student-wise Attendance",
        columns: [
          { key: "section", label: "Class" }, { key: "rollNo", label: "Roll" }, { key: "student", label: "Student" }, { key: "admissionNo", label: "Adm. No" },
          { key: "total", label: "Days", align: "right" }, { key: "present", label: "Present", align: "right" }, { key: "absent", label: "Absent", align: "right" },
          { key: "late", label: "Late", align: "right" }, { key: "leave", label: "Leave", align: "right" }, { key: "percentage", label: "%", align: "right" },
        ],
        rows,
      };
    },
  },
  admissions: {
    label: "Admission applications",
    permission: ["admissions.read", "reports.read"],
    filters: ["from", "to", "status", "classId"],
    async run(ctx, f) {
      const rows = await db.admission.findMany({
        where: {
          schoolId: ctx.schoolId, deletedAt: null, status: (f.status as Prisma.AdmissionWhereInput["status"]) || undefined, applyingClassId: f.classId || undefined,
          createdAt: { gte: d(f.from), lte: f.to ? new Date(d(f.to)!.getTime() + 864e5 - 1) : undefined },
        },
        orderBy: { createdAt: "asc" },
      });
      const classes = await db.class.findMany({ where: { id: { in: rows.map((r) => r.applyingClassId) } } });
      return {
        title: "Admission Applications",
        columns: [
          { key: "applicationNo", label: "Application No" }, { key: "date", label: "Submitted" }, { key: "student", label: "Student" }, { key: "dob", label: "DOB" },
          { key: "gender", label: "Gender" }, { key: "className", label: "Class" }, { key: "parent", label: "Parent" }, { key: "mobile", label: "Mobile" },
          { key: "email", label: "Email" }, { key: "city", label: "City" }, { key: "status", label: "Status" },
        ],
        rows: rows.map((a) => ({
          applicationNo: a.applicationNo, date: fmt(a.createdAt), student: `${a.studentFirstName} ${a.studentLastName}`, dob: fmt(a.dob), gender: a.gender,
          className: classes.find((c) => c.id === a.applyingClassId)?.name, parent: a.primaryContactName, mobile: a.mobile, email: a.email ?? "", city: a.city, status: a.status,
        })),
      };
    },
  },
  "exam-results": {
    label: "Examination results",
    permission: ["exams.approve", "reports.read", "results.read"],
    filters: ["examinationId", "sectionId"],
    async run(ctx, f) {
      if (!f.examinationId) throw badRequest("Select an examination");
      const exam = await db.examination.findFirst({ where: { id: f.examinationId, schoolId: ctx.schoolId }, include: { subjects: true } });
      if (!exam) throw badRequest("Invalid examination");
      const subjects = await db.subject.findMany({ where: { id: { in: exam.subjects.map((s) => s.subjectId) } } });
      const cards = await db.reportCard.findMany({ where: { examinationId: exam.id, sectionId: f.sectionId || undefined }, include: { student: true }, orderBy: { rank: "asc" } });
      const marks = await db.mark.findMany({ where: { examSubjectId: { in: exam.subjects.map((s) => s.id) } } });
      return {
        title: `Results — ${exam.name}`,
        columns: [
          { key: "rank", label: "Rank" }, { key: "student", label: "Student" }, { key: "admissionNo", label: "Adm. No" },
          ...exam.subjects.map((es) => ({ key: es.id, label: subjects.find((s) => s.id === es.subjectId)?.code ?? "", align: "right" as const })),
          { key: "total", label: "Total", align: "right" }, { key: "percentage", label: "%", align: "right" }, { key: "grade", label: "Grade" }, { key: "result", label: "Result" },
        ],
        rows: cards.map((c) => ({
          rank: c.rank, student: `${c.student.firstName} ${c.student.lastName}`, admissionNo: c.student.admissionNo,
          ...Object.fromEntries(exam.subjects.map((es) => {
            const m = marks.find((x) => x.examSubjectId === es.id && x.studentId === c.studentId);
            return [es.id, m?.isAbsent ? "AB" : Number(m?.marksObtained ?? 0)];
          })),
          total: `${Number(c.totalObtained)}/${Number(c.totalMax)}`, percentage: Number(c.percentage), grade: c.grade, result: c.result,
        })),
      };
    },
  },
  students: {
    label: "Student directory",
    permission: ["students.read", "reports.read"],
    filters: ["classId", "sectionId"],
    async run(ctx, f) {
      const enr = await db.studentEnrollment.findMany({
        where: { schoolId: ctx.schoolId, academicYear: { isCurrent: true }, sectionId: f.sectionId || undefined, section: f.classId ? { classId: f.classId } : undefined, student: { deletedAt: null } },
        include: { student: { include: { parents: { where: { isPrimary: true }, include: { parent: true } } } }, section: { include: { class: true } } },
        orderBy: [{ section: { class: { numericLevel: "asc" } } }, { section: { name: "asc" } }, { rollNo: "asc" }],
      });
      return {
        title: "Student Directory",
        columns: [
          { key: "section", label: "Class" }, { key: "rollNo", label: "Roll" }, { key: "admissionNo", label: "Adm. No" }, { key: "student", label: "Name" },
          { key: "gender", label: "Gender" }, { key: "dob", label: "DOB" }, { key: "parent", label: "Parent" }, { key: "phone", label: "Phone" }, { key: "status", label: "Status" },
        ],
        rows: enr.map((e) => ({
          section: `${e.section.class.name} - ${e.section.name}`, rollNo: e.rollNo, admissionNo: e.student.admissionNo, student: `${e.student.firstName} ${e.student.lastName}`,
          gender: e.student.gender, dob: fmt(e.student.dob), parent: e.student.parents[0]?.parent.name ?? "", phone: e.student.parents[0]?.parent.phone ?? "", status: e.student.status,
        })),
      };
    },
  },
};

export async function runReport(ctx: Ctx, type: string, f: Filters) {
  const def = REPORTS[type];
  if (!def) throw badRequest("Unknown report");
  if (!hasPermission(ctx, def.permission)) throw forbidden("You cannot run this report");
  return def.run(ctx, f);
}
