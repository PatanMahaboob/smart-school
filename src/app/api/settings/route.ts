import { z } from "zod";
import { Prisma } from "@prisma/client";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const GET = route({ auth: "settings.manage" }, async ({ ctx }) => {
  const school = await db.school.findUniqueOrThrow({ where: { id: ctx.schoolId }, include: { settings: true, branches: { where: { deletedAt: null } } } });
  return school;
});

export const PUT = route(
  {
    auth: "settings.manage",
    body: z.object({
      school: z.object({
        name: z.string().trim().min(3).max(120), email: z.string().email().nullable(), phone: z.string().max(20).nullable(), address: z.string().max(250).nullable(),
        city: z.string().max(60).nullable(), state: z.string().max(60).nullable(), pincode: z.string().max(10).nullable(), logoFileId: z.string().nullable(),
        timezone: z.string().max(40),
      }),
      settings: z.object({
        tagline: z.string().max(150).nullable(), principalName: z.string().max(80).nullable(), absenceNotifyTime: hhmm, feeReminderTime: hhmm,
        feeReminderOffsets: z.array(z.number().int().min(-60).max(60)).max(10), feeReminderCustomDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(20),
        lateFeeGraceDays: z.number().int().min(0).max(60), passPercentage: z.number().min(0).max(100),
        gradingScale: z.array(z.object({ min: z.number().min(0).max(100), grade: z.string().min(1).max(4), remark: z.string().max(40).optional() })).min(2).max(12),
        receiptFooter: z.string().max(300).nullable(), mapEmbedUrl: z.string().url().startsWith("https://www.google.com/maps/").nullable().or(z.literal("").transform(() => null)),
        socialLinks: z.record(z.string().url().or(z.literal(""))).nullable(), dataRetentionDays: z.number().int().min(30).max(3650),
      }),
    }),
  },
  async ({ ctx, body }) => {
    try {
      Intl.DateTimeFormat("en", { timeZone: body.school.timezone });
    } catch {
      throw badRequest("Invalid timezone");
    }
    if (body.school.logoFileId && !(await db.fileObject.findFirst({ where: { id: body.school.logoFileId, schoolId: ctx.schoolId, isPublic: true } }))) {
      throw badRequest("Logo must be uploaded as a public image");
    }
    const before = await db.school.findUnique({ where: { id: ctx.schoolId }, include: { settings: true } });
    const s = {
      ...body.settings,
      socialLinks: body.settings.socialLinks ?? Prisma.DbNull,
      feeReminderCustomDates: body.settings.feeReminderCustomDates.map((d) => new Date(`${d}T00:00:00Z`)),
    };
    await db.$transaction([
      db.school.update({ where: { id: ctx.schoolId }, data: body.school }),
      db.schoolSettings.upsert({ where: { schoolId: ctx.schoolId }, update: s, create: { ...s, schoolId: ctx.schoolId } }),
    ]);
    await audit(ctx, "settings.update", "School", ctx.schoolId, { before, after: body });
    return { ok: true };
  },
);
