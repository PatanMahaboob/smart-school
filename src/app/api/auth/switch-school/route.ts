import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { forbidden, notFound } from "@/server/errors";

export const POST = route({ auth: "school.manage", allowNoSchool: true, body: z.object({ schoolId: z.string() }) }, async ({ ctx, body }) => {
  if (!ctx.roles.includes("SUPER_ADMIN")) throw forbidden();
  const s = await db.school.findFirst({ where: { id: body.schoolId, deletedAt: null } });
  if (!s) throw notFound();
  await db.session.update({ where: { id: ctx.sessionId }, data: { schoolId: s.id } });
  return { ok: true };
});
