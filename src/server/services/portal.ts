import { db } from "../db";
import { forbidden } from "../errors";
import { guardianStudentIds, ownStudent, assertCanViewStudent, currentEnrollment } from "../access";
import { hasPermission, type Ctx } from "../http";
import { studentSummary, studentHistory } from "./attendance";
import { balanceOf } from "./fees";
import { portalAnnouncements } from "./announcements";
import { currentAcademicYear, todayInTz } from "../school";

/** Students the signed-in portal user may see (parent: linked children; student: self). */
export async function portalStudents(ctx: Ctx) {
  let ids: string[] = [];
  if (hasPermission(ctx, "portal.parent")) ids = await guardianStudentIds(ctx);
  else if (hasPermission(ctx, "portal.student")) {
    const s = await ownStudent(ctx);
    ids = s ? [s.id] : [];
  } else throw forbidden();
  const year = await currentAcademicYear(ctx.schoolId);
  const students = await db.student.findMany({
    where: { id: { in: ids }, deletedAt: null },
    include: { enrollments: { where: { academicYearId: year.id }, include: { section: { include: { class: true } } } } },
    orderBy: { firstName: "asc" },
  });
  return students.map((s) => ({
    id: s.id, firstName: s.firstName, lastName: s.lastName, admissionNo: s.admissionNo, photoFileId: s.photoFileId,
    className: s.enrollments[0] ? `${s.enrollments[0].section.class.name} - ${s.enrollments[0].section.name}` : "—",
    rollNo: s.enrollments[0]?.rollNo ?? null,
  }));
}

export async function childOverview(ctx: Ctx, studentId: string) {
  const student = await assertCanViewStudent(ctx, studentId);
  const year = await currentAcademicYear(ctx.schoolId);
  const school = await db.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });
  const today = todayInTz(school.timezone);
  const enr = await currentEnrollment(studentId, ctx.schoolId);
  const [attendance, recent, invoices, payments, announcements, homework, exams, results, timetable] = await Promise.all([
    studentSummary(studentId, year.startDate, today),
    studentHistory(studentId, new Date(today.getTime() - 30 * 864e5), today),
    db.studentInvoice.findMany({ where: { studentId, status: { not: "CANCELLED" } }, orderBy: { dueDate: "asc" } }),
    db.payment.findMany({
      where: { invoice: { studentId }, status: { in: ["CAPTURED", "REFUNDED", "PARTIALLY_REFUNDED"] } },
      include: { receipt: true, invoice: { select: { invoiceNo: true, title: true } } },
      orderBy: { paidAt: "desc" },
      take: 20,
    }),
    portalAnnouncements(ctx.schoolId, [studentId], 10),
    enr
      ? db.homework.findMany({ where: { sectionId: enr.sectionId, deletedAt: null, dueDate: { gte: new Date(Date.now() - 7 * 864e5) } }, orderBy: { dueDate: "asc" }, take: 10 })
      : [],
    enr
      ? db.examination.findMany({
          where: { classId: enr.section.classId, endDate: { gte: today }, status: { not: "DRAFT" } },
          include: { subjects: true },
          orderBy: { startDate: "asc" },
        })
      : [],
    db.reportCard.findMany({ where: { studentId, examination: { status: "PUBLISHED" } }, include: { examination: { select: { name: true, id: true } } }, orderBy: { generatedAt: "desc" } }),
    enr ? db.timetable.findMany({ where: { sectionId: enr.sectionId }, orderBy: [{ dayOfWeek: "asc" }, { period: "asc" }] }) : [],
  ]);
  const subjectIds = [...new Set([...homework.map((h) => h.subjectId), ...exams.flatMap((e) => e.subjects.map((s) => s.subjectId)), ...timetable.map((t) => t.subjectId)])];
  const subjects = await db.subject.findMany({ where: { id: { in: subjectIds } } });
  const sn = (id: string) => subjects.find((s) => s.id === id)?.name ?? "";
  const outstanding = invoices.filter((i) => i.status === "UNPAID" || i.status === "PARTIAL");
  return {
    student: { id: student.id, name: `${student.firstName} ${student.lastName}`, admissionNo: student.admissionNo, dob: student.dob, bloodGroup: student.bloodGroup, photoFileId: student.photoFileId, className: enr ? `${enr.section.class.name} - ${enr.section.name}` : null, rollNo: enr?.rollNo },
    attendance, recentAttendance: recent,
    fees: {
      outstandingTotal: outstanding.reduce((s, i) => s + Number(balanceOf(i)), 0),
      nextDue: outstanding[0] ? { id: outstanding[0].id, title: outstanding[0].title, dueDate: outstanding[0].dueDate, balance: balanceOf(outstanding[0]) } : null,
      invoices: invoices.map((i) => ({ ...i, balance: balanceOf(i) })),
      payments,
    },
    announcements,
    homework: homework.map((h) => ({ ...h, subjectName: sn(h.subjectId) })),
    upcomingExams: exams.map((e) => ({ id: e.id, name: e.name, type: e.type, startDate: e.startDate, endDate: e.endDate, subjects: e.subjects.map((s) => ({ name: sn(s.subjectId), date: s.examDate, maxMarks: s.maxMarks })) })),
    results,
    timetable: timetable.map((t) => ({ ...t, subjectName: sn(t.subjectId) })),
  };
}

export async function inbox(ctx: Ctx, take = 50) {
  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { recipientUserId: ctx.user.id, channel: "IN_APP", status: { in: ["SENT", "READ"] }, schoolId: ctx.schoolId },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, title: true, body: true, eventType: true, createdAt: true, readAt: true },
    }),
    db.notification.count({ where: { recipientUserId: ctx.user.id, channel: "IN_APP", status: "SENT", readAt: null, schoolId: ctx.schoolId } }),
  ]);
  return { items, unread };
}

export async function markRead(ctx: Ctx, ids: string[] | "all") {
  await db.notification.updateMany({
    where: { recipientUserId: ctx.user.id, channel: "IN_APP", readAt: null, ...(ids === "all" ? {} : { id: { in: ids } }) },
    data: { readAt: new Date(), status: "READ" },
  });
}
