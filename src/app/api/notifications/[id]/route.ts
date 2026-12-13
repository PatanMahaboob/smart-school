import { route } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";

export const GET = route({ auth: "notifications.manage" }, async ({ ctx, params }) => {
  const n = await db.notification.findFirst({ where: { id: params.id, schoolId: ctx.schoolId }, include: { logs: { orderBy: { createdAt: "asc" } } } });
  if (!n) throw notFound();
  return n;
});
