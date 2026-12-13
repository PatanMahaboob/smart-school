import { AttendanceStatus } from "@prisma/client";
import { DateTime } from "luxon";
import { db } from "../db";
import { badRequest, forbidden } from "../errors";
import { assertTeacherOfSection, guardianRecipients } from "../access";
import { notify, cancelPending } from "../notifications/engine";
import { enqueueNotification } from "../queue";
import { audit } from "../audit";
import { hasPermission, type Ctx } from "../http";
import { atLocalTime, currentAcademicYear, dateOnly, todayInTz } from "../school";

export async function sectionRoster(ctx: Ctx, sectionId: string, date: Date) {
  await assertTeacherOfSection(ctx, sectionId);
  const year = await currentAcademicYear(ctx.schoolId);
  const section = await db.section.findFirst({ where: { id: sectionId, schoolId: ctx.schoolId }, include: { class: true } });
  if (!section) throw badRequest("Invalid section");
  const enr = await db.studentEnrollment.findMany({
    where: { sectionId, academicYearId: year.id, student: { status: "ACTIVE", deletedAt: null } },
    include: { student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } } },
    orderBy: { rollNo: "asc" },
  });
  const marks = await db.attendance.findMany({ where: { sectionId, date } });
  const m = new Map(marks.map((a) => [a.studentId, a]));
  return {
    section: { id: section.id, name: `${section.class.name} - ${section.name}` },
    date,
    alreadyMarked: marks.length > 0,
    students: enr.map((e) => ({ ...e.student, rollNo: e.rollNo, status: m.get(e.studentId)?.status ?? null, remark: m.get(e.studentId)?.remark ?? null })),
  };
}

/**
 * Saves a section's attendance for a date, then schedules one absence alert per absent student
 * (AttendanceNotification is unique per student+date → no duplicates across resubmissions).
 * Teachers may mark/resubmit for today only; past-date corrections need attendance.manage and are audited.
 */
export async function submitAttendance(
  ctx: Ctx,
  input: { sectionId: string; date: string; entries: { studentId: string; status: AttendanceStatus; remark?: string }[] },
) {
  await assertTeacherOfSection(ctx, input.sectionId);
  const school = await db.school.findUniqueOrThrow({ where: { id: ctx.schoolId }, include: { settings: true } });
  const date = dateOnly(input.date);
  const today = todayInTz(school.timezone);
  if (date > today) throw badRequest("Attendance cannot be marked for a future date");
  const isAdmin = hasPermission(ctx, "attendance.manage");
  if (date.getTime() !== today.getTime() && !isAdmin) throw forbidden("Only administrators can correct past attendance");
  if (DateTime.fromJSDate(date, { zone: "utc" }).weekday === 7) throw badRequest("Sunday is not a working day");

  const year = await currentAcademicYear(ctx.schoolId);
  const enrolled = await db.studentEnrollment.findMany({ where: { sectionId: input.sectionId, academicYearId: year.id }, select: { studentId: true } });
  const allowed = new Set(enrolled.map((e) => e.studentId));
  const bad = input.entries.find((e) => !allowed.has(e.studentId));
  if (bad) throw badRequest("A student in the list is not enrolled in this section");

  const existing = await db.attendance.findMany({ where: { sectionId: input.sectionId, date } });
  const prev = new Map(existing.map((a) => [a.studentId, a]));

  const saved = await db.$transaction(async (tx) => {
    const out = [];
    for (const e of input.entries) {
      const before = prev.get(e.studentId);
      const rec = await tx.attendance.upsert({
        where: { studentId_date: { studentId: e.studentId, date } },
        update: { status: e.status, remark: e.remark, markedById: ctx.user.id, sectionId: input.sectionId },
        create: {
          schoolId: ctx.schoolId, studentId: e.studentId, sectionId: input.sectionId, academicYearId: year.id, date,
          status: e.status, remark: e.remark, markedById: ctx.user.id,
        },
      });
      if (before && before.status !== e.status) {
        await audit(ctx, "attendance.correct", "Attendance", rec.id, { before: { status: before.status }, after: { status: e.status } }, tx);
      }
      out.push({ rec, before });
    }
    return out;
  });

  // Absence workflow
  const tz = school.timezone;
  const notifyAt = atLocalTime(date, school.settings?.absenceNotifyTime ?? "10:00", tz);
  const at = notifyAt < new Date() ? new Date() : notifyAt;
  const section = await db.section.findUniqueOrThrow({ where: { id: input.sectionId }, include: { class: true } });
  let scheduled = 0, cancelled = 0;

  for (const { rec, before } of saved) {
    if (rec.status === "ABSENT") {
      const existingAlert = await db.attendanceNotification.findUnique({ where: { studentId_date: { studentId: rec.studentId, date } } });
      if (existingAlert && existingAlert.status !== "CANCELLED") continue; // already scheduled/dispatched
      if (existingAlert?.status === "CANCELLED") {
        // Re-marked absent after a correction: revive the same notifications instead of creating new ones.
        await db.notification.updateMany({
          where: { id: { in: existingAlert.notificationIds }, status: "CANCELLED" },
          data: { status: "PENDING", scheduledAt: at, lastError: null },
        });
        for (const id of existingAlert.notificationIds) await enqueueNotification(id, at, Date.now());
        await db.attendanceNotification.update({ where: { id: existingAlert.id }, data: { status: "SCHEDULED", scheduledFor: at } });
        scheduled++;
        continue;
      }
      // Claim the (student, date) slot first; a concurrent submission loses on the unique constraint.
      const claim = await db.attendanceNotification
        .create({ data: { schoolId: ctx.schoolId, studentId: rec.studentId, date, scheduledFor: at } })
        .catch(() => null);
      if (!claim) continue;
      const gs = await guardianRecipients([rec.studentId]);
      const st = gs[0]?.student;
      const ids = await notify({
        schoolId: ctx.schoolId,
        eventType: "STUDENT_ABSENT",
        recipients: gs.map((g) => g.recipient),
        variables: {
          parentName: gs[0]?.recipient.name ?? "Parent", studentName: st ? `${st.firstName} ${st.lastName}` : "",
          className: `${section.class.name} - ${section.name}`, date: DateTime.fromJSDate(date, { zone: "utc" }).toFormat("dd LLL yyyy"),
        },
        relatedType: "Attendance",
        relatedId: rec.id,
        dedupeKey: `absence:${rec.studentId}:${input.date}`,
        scheduledAt: at,
      });
      await db.attendanceNotification.update({ where: { id: claim.id }, data: { notificationIds: ids } });
      scheduled++;
    } else if (before?.status === "ABSENT") {
      cancelled += await cancelPending(ctx.schoolId, "Attendance", rec.id, "Attendance corrected");
      await db.attendanceNotification.updateMany({ where: { studentId: rec.studentId, date, status: "SCHEDULED" }, data: { status: "CANCELLED" } });
    }
  }
  const counts = saved.reduce<Record<string, number>>((m, s) => ((m[s.rec.status] = (m[s.rec.status] ?? 0) + 1), m), {});
  return { saved: saved.length, counts, absenceAlertsScheduled: scheduled, alertsCancelled: cancelled, notifyAt: at };
}

// ── Reports ──

export function pct(present: number, total: number) {
  return total ? Math.round((present / total) * 1000) / 10 : 0;
}

/** Present + Late count as attended; Leave is excluded from neither (counts as a working day). */
export async function studentSummary(studentId: string, from?: Date, to?: Date) {
  const rows = await db.attendance.groupBy({
    by: ["status"],
    where: { studentId, date: from || to ? { gte: from, lte: to } : undefined },
    _count: true,
  });
  const c = Object.fromEntries(rows.map((r) => [r.status, r._count])) as Partial<Record<AttendanceStatus, number>>;
  const total = (c.PRESENT ?? 0) + (c.ABSENT ?? 0) + (c.LATE ?? 0) + (c.LEAVE ?? 0);
  const attended = (c.PRESENT ?? 0) + (c.LATE ?? 0);
  return { present: c.PRESENT ?? 0, absent: c.ABSENT ?? 0, late: c.LATE ?? 0, leave: c.LEAVE ?? 0, total, attended, percentage: pct(attended, total) };
}

export async function studentHistory(studentId: string, from: Date, to: Date) {
  return db.attendance.findMany({ where: { studentId, date: { gte: from, lte: to } }, orderBy: { date: "desc" }, select: { date: true, status: true, remark: true } });
}

export async function monthlySectionReport(ctx: Ctx, sectionId: string, month: string) {
  if (!hasPermission(ctx, ["attendance.manage", "reports.read"])) await assertTeacherOfSection(ctx, sectionId);
  const start = dateOnly(`${month}-01`);
  const end = dateOnly(DateTime.fromISO(`${month}-01`).endOf("month").toISODate()!);
  const year = await currentAcademicYear(ctx.schoolId);
  const enr = await db.studentEnrollment.findMany({
    where: { sectionId, academicYearId: year.id, schoolId: ctx.schoolId },
    include: { student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } } },
    orderBy: { rollNo: "asc" },
  });
  const att = await db.attendance.findMany({ where: { sectionId, date: { gte: start, lte: end } } });
  const days = [...new Set(att.map((a) => a.date.toISOString().slice(0, 10)))].sort();
  const rows = enr.map((e) => {
    const mine = att.filter((a) => a.studentId === e.studentId);
    const byDay = Object.fromEntries(mine.map((a) => [a.date.toISOString().slice(0, 10), a.status]));
    const attended = mine.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
    return {
      studentId: e.studentId, rollNo: e.rollNo, name: `${e.student.firstName} ${e.student.lastName}`, admissionNo: e.student.admissionNo, byDay,
      present: mine.filter((a) => a.status === "PRESENT").length, absent: mine.filter((a) => a.status === "ABSENT").length,
      late: mine.filter((a) => a.status === "LATE").length, leave: mine.filter((a) => a.status === "LEAVE").length,
      percentage: pct(attended, mine.length),
    };
  });
  return { month, days, rows };
}

/** School-wide daily summary per section + absentee and late lists. */
export async function dailySummary(ctx: Ctx, date: Date) {
  const year = await currentAcademicYear(ctx.schoolId);
  const sections = await db.section.findMany({
    where: { schoolId: ctx.schoolId, deletedAt: null, class: { academicYearId: year.id } },
    include: { class: true, _count: { select: { enrollments: true } } },
    orderBy: [{ class: { numericLevel: "asc" } }, { name: "asc" }],
  });
  const att = await db.attendance.findMany({
    where: { schoolId: ctx.schoolId, date },
    include: { student: { select: { firstName: true, lastName: true, admissionNo: true } } },
  });
  const bySection = sections.map((s) => {
    const a = att.filter((x) => x.sectionId === s.id);
    const c = (st: AttendanceStatus) => a.filter((x) => x.status === st).length;
    return {
      sectionId: s.id, name: `${s.class.name} - ${s.name}`, enrolled: s._count.enrollments, marked: a.length,
      present: c("PRESENT"), absent: c("ABSENT"), late: c("LATE"), leave: c("LEAVE"),
      percentage: pct(c("PRESENT") + c("LATE"), a.length),
    };
  });
  const sn = new Map(sections.map((s) => [s.id, `${s.class.name} - ${s.name}`]));
  const list = (st: AttendanceStatus) =>
    att.filter((a) => a.status === st).map((a) => ({ studentId: a.studentId, name: `${a.student.firstName} ${a.student.lastName}`, admissionNo: a.student.admissionNo, section: sn.get(a.sectionId), remark: a.remark }));
  return { date, bySection, absentees: list("ABSENT"), late: list("LATE") };
}
