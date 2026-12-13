import { requirePageAuth } from "@/server/page-auth";
import { AppShell } from "@/components/app/AppShell";
import { PORTAL_NAV } from "@/components/app/nav";
import { ChildProvider, ChildSwitcher } from "@/components/app/ChildContext";

export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const a = await requirePageAuth({ area: "portal" });
  return (
    <ChildProvider>
      <AppShell me={{ id: a.user.id, name: a.user.name, username: a.user.username, roles: a.roles, permissions: a.permissionList, school: a.school }} groups={[{ label: a.permissionList.includes("portal.parent") ? "Parent portal" : "Student portal", items: PORTAL_NAV }]} portalTop={<ChildSwitcher />}>
        {children}
      </AppShell>
    </ChildProvider>
  );
}
