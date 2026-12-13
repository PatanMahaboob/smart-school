import { z } from "zod";
import { route, zPage, paging } from "@/server/http";
import { db } from "@/server/db";

export const GET = route({ auth: "audit.read", query: zPage.extend({ entity: z.string().optional(), action: z.string().optional() }) }, async ({ ctx, query }) => {
  const where = {
    ...(ctx.roles.includes("SUPER_ADMIN") ? { OR: [{ schoolId: ctx.schoolId }, { schoolId: null }] } : { schoolId: ctx.schoolId }),
    // School admins see their school; super admins additionally see global (school-less) events.
    entity: query.entity || undefined,
    action: query.action ? { contains: query.action } : undefined,
  };
  const [items, total] = await Promise.all([db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, ...paging(query) }), db.auditLog.count({ where })]);
  const users = await db.user.findMany({ where: { id: { in: items.map((i) => i.userId).filter(Boolean) as string[] } }, select: { id: true, name: true, username: true } });
  return { total, items: items.map((i) => ({ ...i, user: users.find((u) => u.id === i.userId) ?? null })) };
});
