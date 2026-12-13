import { route } from "@/server/http";
import { db } from "@/server/db";

export const GET = route({ auth: "user", allowNoSchool: true }, async ({ ctx }) => {
  const [user, school, schools] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { id: true, name: true, username: true, email: true, mfaEnabled: true, mustChangePassword: true } }),
    ctx.schoolId ? db.school.findUnique({ where: { id: ctx.schoolId }, select: { id: true, name: true, code: true, logoFileId: true } }) : null,
    ctx.roles.includes("SUPER_ADMIN") ? db.school.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }) : [],
  ]);
  return { user, school, schools, roles: ctx.roles, permissions: [...ctx.permissions] };
});
