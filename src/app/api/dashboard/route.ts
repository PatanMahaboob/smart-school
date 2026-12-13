import { route, hasPermission } from "@/server/http";
import { adminDashboard, teacherDashboard } from "@/server/services/dashboard";

export const GET = route({ auth: "user" }, async ({ ctx }) => {
  const out: Record<string, unknown> = {};
  if (hasPermission(ctx, ["reports.read", "fees.read", "admissions.read", "settings.manage"])) out.admin = await adminDashboard(ctx);
  if (ctx.roles.includes("TEACHER")) out.teacher = await teacherDashboard(ctx);
  return out;
});
