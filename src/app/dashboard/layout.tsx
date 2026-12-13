import { requirePageAuth } from "@/server/page-auth";
import { AppShell } from "@/components/app/AppShell";
import { STAFF_NAV } from "@/components/app/nav";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const a = await requirePageAuth({ area: "staff" });
  const schools = a.roles.includes("SUPER_ADMIN") ? await db.school.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }) : [];
  return (
    <AppShell me={{ id: a.user.id, name: a.user.name, username: a.user.username, roles: a.roles, permissions: a.permissionList, school: a.school, schools }} groups={STAFF_NAV}>
      {children}
    </AppShell>
  );
}
