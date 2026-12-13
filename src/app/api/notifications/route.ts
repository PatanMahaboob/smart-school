import { z } from "zod";
import { NotificationChannel, NotificationStatus } from "@prisma/client";
import { route, zPage, paging } from "@/server/http";
import { db } from "@/server/db";

export const GET = route(
  { auth: "notifications.manage", query: zPage.extend({ status: z.nativeEnum(NotificationStatus).optional(), channel: z.nativeEnum(NotificationChannel).optional(), eventType: z.string().optional() }) },
  async ({ ctx, query }) => {
    const where = {
      schoolId: ctx.schoolId, status: query.status, channel: query.channel, eventType: query.eventType || undefined,
      OR: query.q ? [{ recipientName: { contains: query.q, mode: "insensitive" as const } }, { recipientAddress: { contains: query.q } }] : undefined,
    };
    const [items, total] = await Promise.all([db.notification.findMany({ where, orderBy: { createdAt: "desc" }, ...paging(query) }), db.notification.count({ where })]);
    return { items, total };
  },
);
