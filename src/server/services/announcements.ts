import { AnnouncementType, Prisma } from "@prisma/client";
import { DateTime } from "luxon";
import { db } from "../db";
import { badRequest, notFound } from "../errors";
import { guardianRecipients } from "../access";
import { notify, cancelPending } from "../notifications/engine";
import { audit } from "../audit";
import type { Ctx } from "../http";
import { currentAcademicYear } from "../school";

export interface AnnouncementInput {
  type: AnnouncementType;
  title: string;
  body: string;
  audience: "ALL" | "TARGETED" | "STAFF";
  classIds: string[];
  sectionIds: string[];
  publishAt?: Date | null;
  eventDate?: Date | null;
  eventEndDate?: Date | null;
  showOnWebsite: boolean;
  notifyParents: boolean;
  attachmentIds: string[];
  action: "draft" | "publish" | "schedule";
}

export async function saveAnnouncement(ctx: Ctx, input: AnnouncementInput, id?: string) {
  if (input.audience === "TARGETED" && !input.classIds.length && !input.sectionIds.length) throw badRequest("Select at least one class or section");
  if (input.type === "HOLIDAY" && !input.eventDate) throw badRequest("Holiday date is required");
  if (input.action === "schedule" && (!input.publishAt || input.publishAt < new Date())) throw badRequest("Choose a future publish time");
  if (input.attachmentIds.length) {
    const n = await db.fileObject.count({ where: { id: { in: input.attachmentIds }, schoolId: ctx.schoolId } });
    if (n !== input.attachmentIds.length) throw badRequest("Invalid attachment");
  }
  const data = {
    type: input.type, title: input.title, body: input.body, audience: input.audience,
    publishAt: input.action === "schedule" ? input.publishAt : null, eventDate: input.eventDate, eventEndDate: input.eventEndDate,
    // Targeted/staff notices are internal: never shown on the public website.
    showOnWebsite: input.audience === "ALL" && input.showOnWebsite, notifyParents: input.audience !== "STAFF" && input.notifyParents,
    attachmentIds: input.attachmentIds,
    status: input.action === "schedule" ? ("SCHEDULED" as const) : ("DRAFT" as const),
  };
  const recipients = [
    ...input.classIds.map((classId) => ({ classId })),
    ...input.sectionIds.map((sectionId) => ({ sectionId })),
  ];
  let a;
  if (id) {
    const ex = await db.announcement.findFirst({ where: { id, schoolId: ctx.schoolId } });
    if (!ex) throw notFound();
    if (ex.status === "PUBLISHED" || ex.status === "CANCELLED") throw badRequest("Published or cancelled announcements cannot be edited");
    a = await db.announcement.update({ where: { id }, data: { ...data, recipients: { deleteMany: {}, create: recipients } } });
  } else {
    a = await db.announcement.create({ data: { ...data, schoolId: ctx.schoolId, createdById: ctx.user.id, recipients: { create: recipients } } });
  }
  await audit(ctx, id ? "announcement.update" : "announcement.create", "Announcement", a.id, { after: { title: a.title, action: input.action } });
  if (input.action === "publish") await publishAnnouncement(ctx.schoolId, a.id);
  return db.announcement.findUniqueOrThrow({ where: { id: a.id } });
}

async function targetStudentIds(schoolId: string, announcementId: string) {
  const a = await db.announcement.findUniqueOrThrow({ where: { id: announcementId }, include: { recipients: true } });
  const year = await currentAcademicYear(schoolId);
  const classIds = a.recipients.map((r) => r.classId).filter(Boolean) as string[];
  const sectionIds = a.recipients.map((r) => r.sectionId).filter(Boolean) as string[];
  const where: Prisma.StudentEnrollmentWhereInput = { schoolId, academicYearId: year.id, student: { status: "ACTIVE", deletedAt: null } };
  if (a.audience === "TARGETED") where.OR = [{ sectionId: { in: sectionIds } }, { section: { classId: { in: classIds } } }];
  const enr = await db.studentEnrollment.findMany({ where, select: { studentId: true } });
  return enr.map((e) => e.studentId);
}

/** Publishes (website + portals) and fans out notifications to targeted parents (one per parent). */
export async function publishAnnouncement(schoolId: string, id: string) {
  const r = await db.announcement.updateMany({
    where: { id, schoolId, status: { in: ["DRAFT", "SCHEDULED"] } },
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });
  if (!r.count) return { published: false, notified: 0 };
  const a = await db.announcement.findUniqueOrThrow({ where: { id } });
  if (!a.notifyParents || a.audience === "STAFF") return { published: true, notified: 0 };

  const school = await db.school.findUniqueOrThrow({ where: { id: schoolId } });
  const gs = await guardianRecipients(await targetStudentIds(schoolId, id));
  const byParent = new Map(gs.map((g) => [g.parentId, g.recipient]));
  const fmt = (d: Date) => DateTime.fromJSDate(d, { zone: "utc" }).toFormat("dd LLL yyyy");
  const dates = a.eventDate ? (a.eventEndDate && a.eventEndDate > a.eventDate ? `${fmt(a.eventDate)} to ${fmt(a.eventEndDate)}` : fmt(a.eventDate)) : "";
  const summary = a.body.length > 200 ? a.body.slice(0, 197) + "…" : a.body;
  const ids = await notify({
    schoolId,
    eventType: a.type === "HOLIDAY" ? "HOLIDAY" : "ANNOUNCEMENT",
    recipients: [...byParent.values()],
    variables: { schoolName: school.name, title: a.title, summary, dates },
    relatedType: "Announcement",
    relatedId: a.id,
    dedupeKey: `announcement:${a.id}`,
  });
  return { published: true, notified: ids.length };
}

export async function cancelAnnouncement(ctx: Ctx, id: string) {
  const a = await db.announcement.findFirst({ where: { id, schoolId: ctx.schoolId } });
  if (!a) throw notFound();
  await db.announcement.update({ where: { id }, data: { status: "CANCELLED" } });
  const n = await cancelPending(ctx.schoolId, "Announcement", id, "Announcement cancelled");
  await audit(ctx, "announcement.cancel", "Announcement", id);
  return { cancelledNotifications: n };
}

export async function publishDueAnnouncements() {
  const due = await db.announcement.findMany({ where: { status: "SCHEDULED", publishAt: { lte: new Date() } } });
  for (const a of due) await publishAnnouncement(a.schoolId, a.id);
  return due.length;
}

export async function publicAnnouncements(schoolId: string, take = 20) {
  return db.announcement.findMany({
    where: { schoolId, status: "PUBLISHED", showOnWebsite: true, audience: "ALL" },
    orderBy: { publishedAt: "desc" },
    take,
    select: { id: true, type: true, title: true, body: true, publishedAt: true, eventDate: true, eventEndDate: true, attachmentIds: true },
  });
}

/** Announcements visible to a set of students (parent / student portal). */
export async function portalAnnouncements(schoolId: string, studentIds: string[], take = 30) {
  const year = await currentAcademicYear(schoolId);
  const enr = await db.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, academicYearId: year.id }, include: { section: true } });
  const sectionIds = enr.map((e) => e.sectionId);
  const classIds = enr.map((e) => e.section.classId);
  return db.announcement.findMany({
    where: {
      schoolId, status: "PUBLISHED",
      OR: [{ audience: "ALL" }, { audience: "TARGETED", recipients: { some: { OR: [{ sectionId: { in: sectionIds } }, { classId: { in: classIds } }] } } }],
    },
    orderBy: { publishedAt: "desc" },
    take,
  });
}
