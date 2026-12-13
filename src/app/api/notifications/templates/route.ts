import { z } from "zod";
import { NotificationChannel } from "@prisma/client";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { DEFAULT_TEMPLATES } from "@/server/notifications/templates";
import { audit } from "@/server/audit";

export const GET = route({ auth: "notifications.manage" }, async ({ ctx }) => {
  const rows = await db.notificationTemplate.findMany({ where: { OR: [{ schoolId: ctx.schoolId }, { schoolId: null }] }, orderBy: [{ eventType: "asc" }, { channel: "asc" }] });
  return { templates: rows, events: DEFAULT_TEMPLATES.map((t) => ({ eventType: t.eventType, variables: t.variables })) };
});

/** Saves a school-level override of a template (system defaults stay untouched). */
export const PUT = route(
  {
    auth: "notifications.manage",
    body: z.object({
      eventType: z.string(), channel: z.nativeEnum(NotificationChannel), providerTemplate: z.string().max(100).nullable().optional(),
      language: z.string().max(10).default("en"), subject: z.string().max(150).optional(), body: z.string().min(3).max(1500), isActive: z.boolean().default(true),
    }),
  },
  async ({ ctx, body }) => {
    const def = DEFAULT_TEMPLATES.find((d) => d.eventType === body.eventType);
    const data = { ...body, variables: def?.variables ?? [] };
    const r = await db.notificationTemplate.upsert({
      where: { schoolId_eventType_channel: { schoolId: ctx.schoolId, eventType: body.eventType, channel: body.channel } },
      update: data,
      create: { ...data, schoolId: ctx.schoolId },
    });
    await audit(ctx, "notification.template", "NotificationTemplate", r.id, { after: body });
    return r;
  },
);
