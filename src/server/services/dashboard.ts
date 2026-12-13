import { DateTime } from "luxon";
import { db } from "../db";
import type { Ctx } from "../http";
import { currentAcademicYear, todayInTz } from "../school";

/** Admin analytics: KPIs plus series for the dashboard charts. */
export async function adminDashboard(ctx: Ctx) {
  const sid = ctx.schoolId;
  const school = await db.school.findUniqueOrThrow({ where: { id: sid } });
  const year = await currentAcademicYear(sid);
  const today = todayInTz(school.timezone);
  const start12 = DateTime.fromJSDate(today).minus({ months: 11 }).startOf("month").toJSDate();

  const [
    students, teachers, staff, classes, admissionsByStatus, todayAtt, invAgg, upcoming, monthlyFees, attTrend, classDist, admTrend, examPerf, outstandingByClass, pendingLeaves, failedNotifs,
  ] = await Promise.all([
    db.student.count({ where: { schoolId: sid, deletedAt: null, status: "ACTIVE" } }),
    db.teacher.count({ where: { schoolId: sid, staff: { isActive: true, deletedAt: null } } }),
    db.staff.count({ where: { schoolId: sid, isActive: true, deletedAt: null } }),
    db.class.count({ where: { academicYearId: year.id, deletedAt: null } }),
    // Admissions are usually for the current or the upcoming academic year.
    db.academicYear
      .findMany({ where: { schoolId: sid, startDate: { gte: year.startDate } }, select: { id: true } })
      .then((ys) => db.admission.groupBy({ by: ["status"], where: { schoolId: sid, academicYearId: { in: ys.map((y) => y.id) }, deletedAt: null }, _count: true })),
    db.attendance.groupBy({ by: ["status"], where: { schoolId: sid, date: today }, _count: true }),
    db.studentInvoice.aggregate({ where: { schoolId: sid, academicYearId: year.id, status: { not: "CANCELLED" } }, _sum: { total: true, amountPaid: true } }),
    db.studentInvoice.findMany({
      where: { schoolId: sid, status: { in: ["UNPAID", "PARTIAL"] }, dueDate: { gte: today, lte: new Date(today.getTime() + 14 * 864e5) } },
      include: { student: { select: { firstName: true, lastName: true, admissionNo: true } } },
      orderBy: { dueDate: "asc" },
      take: 8,
    }),
    db.$queryRaw<{ month: string; amount: number }[]>`
      SELECT to_char(date_trunc('month', "paidAt" AT TIME ZONE ${school.timezone}), 'YYYY-MM') AS month, SUM(amount - "refundedAmount")::float AS amount
      FROM "Payment" WHERE "schoolId" = ${sid} AND status IN ('CAPTURED','PARTIALLY_REFUNDED') AND "paidAt" >= ${start12}
      GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<{ date: Date; present: number; total: number }[]>`
      SELECT date, SUM(CASE WHEN status IN ('PRESENT','LATE') THEN 1 ELSE 0 END)::int AS present, COUNT(*)::int AS total
      FROM "Attendance" WHERE "schoolId" = ${sid} AND date >= ${new Date(today.getTime() - 30 * 864e5)}
      GROUP BY date ORDER BY date`,
    db.$queryRaw<{ name: string; level: number; count: number }[]>`
      SELECT c.name, c."numericLevel" AS level, COUNT(e.id)::int AS count FROM "Class" c
      JOIN "Section" s ON s."classId" = c.id LEFT JOIN "StudentEnrollment" e ON e."sectionId" = s.id
      WHERE c."academicYearId" = ${year.id} AND c."deletedAt" IS NULL GROUP BY c.name, c."numericLevel" ORDER BY c."numericLevel"`,
    db.$queryRaw<{ month: string; count: number }[]>`
      SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month, COUNT(*)::int AS count
      FROM "Admission" WHERE "schoolId" = ${sid} AND "createdAt" >= ${start12} GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<{ exam: string; avg: number; pass: number; total: number }[]>`
      SELECT e.name || ' · ' || c.name AS exam, AVG(r.percentage)::float AS avg,
             SUM(CASE WHEN r.result = 'PASS' THEN 1 ELSE 0 END)::int AS pass, COUNT(*)::int AS total
      FROM "ReportCard" r JOIN "Examination" e ON e.id = r."examinationId" JOIN "Class" c ON c.id = e."classId"
      WHERE r."schoolId" = ${sid} AND e."academicYearId" = ${year.id} AND e.status IN ('APPROVED','PUBLISHED')
      GROUP BY e.name, c.name, c."numericLevel", e."endDate" ORDER BY e."endDate" DESC, c."numericLevel" LIMIT 10`,
    db.$queryRaw<{ name: string; outstanding: number }[]>`
      SELECT c.name, SUM(i.total - i."amountPaid")::float AS outstanding
      FROM "StudentInvoice" i JOIN "FeeStructure" f ON f.id = i."feeStructureId" JOIN "Class" c ON c.id = f."classId"
      WHERE i."schoolId" = ${sid} AND i.status IN ('UNPAID','PARTIAL') GROUP BY c.name, c."numericLevel" ORDER BY c."numericLevel"`,
    db.leaveApplication.count({ where: { schoolId: sid, status: "PENDING" } }),
    db.notification.count({ where: { schoolId: sid, status: { in: ["FAILED", "NOT_CONFIGURED"] }, createdAt: { gte: new Date(Date.now() - 7 * 864e5) } } }),
  ]);

  const a = Object.fromEntries(admissionsByStatus.map((x) => [x.status, x._count])) as Record<string, number>;
  const t = Object.fromEntries(todayAtt.map((x) => [x.status, x._count])) as Record<string, number>;
  const marked = Object.values(t).reduce((s, n) => s + n, 0);
  const thisMonth = DateTime.fromJSDate(today).toFormat("yyyy-MM");
  const months = Array.from({ length: 12 }, (_, i) => DateTime.fromJSDate(start12).plus({ months: i }).toFormat("yyyy-MM"));
  const billed = Number(invAgg._sum.total ?? 0), collected = Number(invAgg._sum.amountPaid ?? 0);

  return {
    academicYear: year.name,
    kpis: {
      students, teachers, staff, classes,
      admissions: { new: (a.SUBMITTED ?? 0), pending: (a.UNDER_REVIEW ?? 0) + (a.DOCUMENTS_REQUESTED ?? 0) + (a.SUBMITTED ?? 0), approved: (a.APPROVED ?? 0) + (a.ENROLLED ?? 0), rejected: a.REJECTED ?? 0 },
      attendanceToday: { marked, present: (t.PRESENT ?? 0) + (t.LATE ?? 0), absent: t.ABSENT ?? 0, late: t.LATE ?? 0, percentage: marked ? Math.round((((t.PRESENT ?? 0) + (t.LATE ?? 0)) / marked) * 1000) / 10 : null },
      fees: { billed, collected, outstanding: billed - collected, monthRevenue: monthlyFees.find((m) => m.month === thisMonth)?.amount ?? 0 },
      pendingLeaves, failedNotifications: failedNotifs,
    },
    charts: {
      monthlyFees: months.map((m) => ({ month: DateTime.fromFormat(m, "yyyy-MM").toFormat("LLL yy"), amount: monthlyFees.find((x) => x.month === m)?.amount ?? 0 })),
      attendanceTrend: attTrend.map((r) => ({ date: DateTime.fromJSDate(r.date, { zone: "utc" }).toFormat("dd LLL"), percentage: r.total ? Math.round((r.present / r.total) * 1000) / 10 : 0 })),
      classDistribution: classDist.map((c) => ({ name: c.name, students: c.count })),
      admissionTrend: months.map((m) => ({ month: DateTime.fromFormat(m, "yyyy-MM").toFormat("LLL yy"), applications: admTrend.find((x) => x.month === m)?.count ?? 0 })),
      examPerformance: examPerf.map((e) => ({ exam: e.exam, average: Math.round(e.avg * 10) / 10, passRate: Math.round((e.pass / e.total) * 1000) / 10 })),
      outstandingByClass,
    },
    upcomingDues: upcoming.map((i) => ({ id: i.id, invoiceNo: i.invoiceNo, student: `${i.student.firstName} ${i.student.lastName}`, admissionNo: i.student.admissionNo, dueDate: i.dueDate, balance: Number(i.total) - Number(i.amountPaid) })),
  };
}

/** Teacher home: assigned sections, today's timetable, pending work. */
export async function teacherDashboard(ctx: Ctx) {
  const staff = await db.staff.findFirst({ where: { userId: ctx.user.id, schoolId: ctx.schoolId }, include: { teacher: true } });
  const t = staff?.teacher;
  if (!t) return { teacher: null };
  const school = await db.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });
  const today = todayInTz(school.timezone);
  const dow = DateTime.fromJSDate(today, { zone: "utc" }).weekday;
  const [assignments, classSections, timetable, homework] = await Promise.all([
    db.teacherAssignment.findMany({ where: { teacherId: t.id }, include: { section: { include: { class: true } } } }),
    db.section.findMany({ where: { classTeacherId: t.id, deletedAt: null }, include: { class: true } }),
    db.timetable.findMany({ where: { teacherId: t.id, dayOfWeek: dow }, orderBy: { period: "asc" }, include: { section: { include: { class: true } } } }),
    db.homework.findMany({ where: { teacherId: t.id, deletedAt: null, dueDate: { gte: today } }, orderBy: { dueDate: "asc" }, take: 5, include: { _count: { select: { submissions: true } } } }),
  ]);
  const subjects = await db.subject.findMany({ where: { id: { in: [...assignments.map((a) => a.subjectId), ...timetable.map((x) => x.subjectId)] } } });
  const sn = (id: string) => subjects.find((s) => s.id === id)?.name ?? "";
  const sectionIds = [...new Set([...assignments.map((a) => a.sectionId), ...classSections.map((s) => s.id)])];
  const marked = await db.attendance.groupBy({ by: ["sectionId"], where: { sectionId: { in: classSections.map((s) => s.id) }, date: today } });
  const pendingMarks = await db.examSubject.findMany({
    where: { subjectId: { in: assignments.map((a) => a.subjectId) }, examination: { status: "MARKS_ENTRY", schoolId: ctx.schoolId } },
    include: { examination: true },
  });
  return {
    teacher: { id: t.id, name: staff!.name, employeeId: staff!.employeeId },
    classSections: classSections.map((s) => ({ id: s.id, name: `${s.class.name} - ${s.name}`, attendanceMarked: marked.some((m) => m.sectionId === s.id) })),
    assignments: assignments.map((a) => ({ sectionId: a.sectionId, section: `${a.section.class.name} - ${a.section.name}`, subjectId: a.subjectId, subject: sn(a.subjectId), classId: a.section.classId })),
    timetable: timetable.map((x) => ({ period: x.period, startTime: x.startTime, endTime: x.endTime, section: `${x.section.class.name} - ${x.section.name}`, subject: sn(x.subjectId) })),
    homework,
    pendingMarks: pendingMarks
      .flatMap((es) =>
        assignments
          .filter((a) => a.subjectId === es.subjectId && a.section.classId === es.examination.classId)
          .map((a) => ({ examSubjectId: es.id, exam: es.examination.name, examId: es.examinationId, subject: sn(es.subjectId), sectionId: a.sectionId, section: `${a.section.class.name} - ${a.section.name}` })),
      ),
    sectionCount: sectionIds.length,
  };
}
