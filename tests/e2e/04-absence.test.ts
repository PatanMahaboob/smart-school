import { describe, expect, it, beforeAll } from "vitest";
import { DateTime } from "luxon";
import { processNotification } from "@/server/notifications/engine";
import { Client, db, login, school } from "./helpers";

/**
 * Mandatory #4: marking a student absent creates exactly one scheduled absence notification
 * (per parent contact), at the configured time, no matter how often attendance is re-submitted.
 */
describe("absence alert", () => {
  let admin: Client;
  let sectionId: string;
  let date: string;
  let roster: string[];
  let absentee: string;
  let tz: string;

  beforeAll(async () => {
    admin = await login("admin");
    const s = await db.school.findUniqueOrThrow({ where: { id: (await school()).id }, include: { settings: true } });
    tz = s.timezone;
    let d = DateTime.now().setZone(tz).startOf("day");
    if (d.weekday === 7) d = d.minus({ days: 1 }); // Sunday is not a working day
    date = d.toISODate()!;
    const year = await db.academicYear.findFirstOrThrow({ where: { schoolId: s.id, isCurrent: true } });
    const section = await db.section.findFirstOrThrow({ where: { deletedAt: null, class: { academicYearId: year.id, name: "Class 3" } } });
    sectionId = section.id;
    const enr = await db.studentEnrollment.findMany({ where: { sectionId, academicYearId: year.id }, orderBy: { rollNo: "asc" } });
    roster = enr.map((e) => e.studentId);
    absentee = roster[0];
    // Clean slate for this (student, date) in case the seed already marked it.
    await db.attendanceNotification.deleteMany({ where: { studentId: absentee, date: new Date(date + "T00:00:00Z") } });
  });

  const submit = (absent: boolean) =>
    admin.post("/api/attendance", { sectionId, date, entries: roster.map((id) => ({ studentId: id, status: id === absentee && absent ? "ABSENT" : "PRESENT" })) });

  const alerts = () => db.notification.findMany({ where: { eventType: "STUDENT_ABSENT", dedupeKey: { startsWith: `absence:${absentee}:${date}:` } } });

  it("schedules one alert per parent contact at the configured time", async () => {
    const r = await submit(true);
    expect(r.counts.ABSENT).toBe(1);
    expect(r.absenceAlertsScheduled).toBe(1);

    const slot = await db.attendanceNotification.findMany({ where: { studentId: absentee, date: new Date(date + "T00:00:00Z") } });
    expect(slot).toHaveLength(1);
    expect(slot[0].status).toBe("SCHEDULED");

    const n = await alerts();
    expect(n.length).toBeGreaterThan(0);
    const contacts = n.map((x) => `${x.recipientUserId ?? x.recipientAddress}|${x.channel}`);
    expect(new Set(contacts).size).toBe(contacts.length); // no duplicates
    const sec = await db.section.findUniqueOrThrow({ where: { id: sectionId } });
    const settings = await db.schoolSettings.findUniqueOrThrow({ where: { schoolId: sec.schoolId } });
    const configured = DateTime.fromISO(`${date}T${settings.absenceNotifyTime}`, { zone: tz }).toJSDate();
    for (const x of n) {
      // At the configured time, or immediately if that time has already passed today.
      expect(x.scheduledAt.getTime()).toBeGreaterThanOrEqual(Math.min(configured.getTime(), Date.now() - 60_000));
      expect(x.body).toMatch(/absent/i);
    }
  });

  it("does not create another alert when the same attendance is submitted again", async () => {
    const before = (await alerts()).map((n) => n.id).sort();
    const r = await submit(true);
    expect(r.absenceAlertsScheduled).toBe(0);
    expect((await alerts()).map((n) => n.id).sort()).toEqual(before);
  });

  it("cancels the alert when corrected to present, and revives the same one if marked absent again", async () => {
    const ids = (await alerts()).filter((n) => n.status === "PENDING").map((n) => n.id).sort();
    const c = await submit(false);
    expect(c.alertsCancelled).toBe(ids.length);
    for (const n of await alerts()) if (ids.includes(n.id)) expect(n.status).toBe("CANCELLED");

    await submit(true);
    const after = await alerts();
    expect(after.map((n) => n.id).sort()).toEqual(expect.arrayContaining(ids));
    expect(after.length).toBe(ids.length + after.filter((n) => !ids.includes(n.id)).length);
    expect(after.filter((n) => ids.includes(n.id)).every((n) => n.status === "PENDING")).toBe(true);
    expect(await db.attendanceNotification.count({ where: { studentId: absentee, date: new Date(date + "T00:00:00Z") } })).toBe(1);

    const audit = await db.auditLog.findMany({ where: { action: "attendance.correct" }, orderBy: { createdAt: "desc" }, take: 2 });
    expect(audit.length).toBeGreaterThan(0);
  });

  it("is never reported as sent while WhatsApp is not configured", async () => {
    const wa = (await alerts()).filter((n) => n.channel === "WHATSAPP" && n.status === "PENDING");
    for (const n of wa) {
      await db.notification.update({ where: { id: n.id }, data: { scheduledAt: new Date() } });
      expect(await processNotification(n.id)).toBe("NOT_CONFIGURED");
      const row = await db.notification.findUniqueOrThrow({ where: { id: n.id }, include: { logs: true } });
      expect(row.sentAt).toBeNull();
      expect(row.lastError).toMatch(/not configured/);
      expect(row.logs.at(-1)?.status).toBe("NOT_CONFIGURED");
    }
  });

  it("does not let a teacher mark a section they do not teach", async () => {
    const teacher = await login("teacher");
    const t = await db.teacher.findFirstOrThrow({ where: { staff: { user: { username: "teacher" } } } });
    const mine = (await db.teacherAssignment.findMany({ where: { teacherId: t.id } })).map((a) => a.sectionId);
    const cls = await db.section.findFirstOrThrow({ where: { schoolId: t.schoolId, deletedAt: null, id: { notIn: mine }, OR: [{ classTeacherId: null }, { classTeacherId: { not: t.id } }] } });
    const res = await teacher.req("POST", "/api/attendance", { sectionId: cls.id, date, entries: [{ studentId: absentee, status: "PRESENT" }] });
    expect(res.status).toBe(403);
  });
});
