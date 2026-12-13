import { z } from "zod";
import { AnnouncementType } from "@prisma/client";
import { route, zPage, paging } from "@/server/http";
import { db } from "@/server/db";
import { saveAnnouncement } from "@/server/services/announcements";
import { announcementBody } from "@/server/bodies";

export const GET = route({ auth: "announcements.manage", query: zPage.extend({ status: z.string().optional(), type: z.nativeEnum(AnnouncementType).optional() }) }, async ({ ctx, query }) => {
  const where = { schoolId: ctx.schoolId, status: (query.status || undefined) as never, type: query.type };
  const [items, total] = await Promise.all([
    db.announcement.findMany({ where, orderBy: { createdAt: "desc" }, ...paging(query), include: { recipients: true } }),
    db.announcement.count({ where }),
  ]);
  const stats = await db.notification.groupBy({ by: ["relatedId", "status"], where: { relatedType: "Announcement", relatedId: { in: items.map((i) => i.id) } }, _count: true });
  return {
    total,
    items: items.map((a) => ({ ...a, delivery: Object.fromEntries(stats.filter((s) => s.relatedId === a.id).map((s) => [s.status, s._count])) })),
  };
});

export const POST = route({ auth: "announcements.manage", body: announcementBody }, async ({ ctx, body }) => saveAnnouncement(ctx, body));
