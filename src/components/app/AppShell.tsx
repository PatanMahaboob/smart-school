"use client";
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Circle, Award, BarChart3, Bell, BellRing, BookOpen, Briefcase, Building2, CalendarCheck, CalendarOff, ClipboardList, Clock, FileText, Globe, GraduationCap, LayoutDashboard, Megaphone, MessageSquare, Plug, Receipt, School, ScrollText, Settings, Settings2, ShieldCheck, Users, Wallet } from "lucide-react";
import { LogOut, Menu, UserCircle, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { post, useApi } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { allowed, type NavGroup, type NavItem } from "./nav";
import type { PermissionKey } from "@/lib/permissions";

type Me = { id: string; name: string; username: string; roles: string[]; permissions: string[]; school: { id: string; name: string; logoFileId: string | null } | null; schools?: { id: string; name: string }[] };
const MeCtx = createContext<Me | null>(null);
export const useMe = () => useContext(MeCtx)!;
export const useCan = () => {
  const me = useMe();
  return (...p: PermissionKey[]) => p.some((x) => me.permissions.includes(x));
};

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = { Award, BarChart3, Bell, BellRing, BookOpen, Briefcase, Building2, CalendarCheck, CalendarOff, ClipboardList, Clock, FileText, Globe, GraduationCap, LayoutDashboard, Megaphone, MessageSquare, Plug, Receipt, School, ScrollText, Settings, Settings2, ShieldCheck, Users, Wallet };
function Icon({ name, className }: { name: string; className?: string }) {
  const I = ICONS[name] ?? Circle;
  return <I className={className} aria-hidden />;
}

function Inbox() {
  const [open, setOpen] = useState(false);
  const { data, mutate } = useApi<{ unread: number; items: { id: string; title: string; body: string; createdAt: string; readAt: string | null }[] }>("/api/me/inbox", { refreshInterval: 60000 });
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ""}`}>
        <Bell className="size-5" />
        {!!data?.unread && <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{data.unread > 99 ? "99+" : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <p className="font-semibold">Notifications</p>
            <button className="text-xs text-brand-700" onClick={async () => { await post("/api/me/inbox", { ids: "all" }); mutate(); }}>Mark all read</button>
          </div>
          <ul className="max-h-96 divide-y overflow-y-auto">
            {data?.items.length === 0 && <li className="p-6 text-center text-sm text-slate-500">You&apos;re all caught up.</li>}
            {data?.items.slice(0, 20).map((n) => (
              <li key={n.id} className={cn("px-4 py-3 text-sm", !n.readAt && "bg-brand-50/60")}>
                <p className="font-medium">{n.title}</p>
                <p className="line-clamp-2 text-slate-600">{n.body}</p>
                <p className="mt-1 text-xs text-slate-400">{fmtDateTime(n.createdAt)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function AppShell({ me, groups, children, portalTop }: { me: Me; groups: NavGroup[]; children: React.ReactNode; portalTop?: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const visible = groups.map((g) => ({ ...g, items: g.items.filter((i) => allowed(me.permissions, i)) })).filter((g) => g.items.length);
  const isActive = (i: NavItem) => (i.href === "/dashboard" || i.href === "/portal" ? path === i.href : path === i.href || path.startsWith(i.href + "/")) &&
    !visible.some((g) => g.items.some((o) => o.href !== i.href && o.href.startsWith(i.href + "/") && path.startsWith(o.href)));
  // Page-level guard mirroring the API permission checks: the most specific nav entry for this path decides.
  const all = groups.flatMap((g) => g.items);
  const owner = all.filter((i) => path === i.href || path.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0];
  const denied = owner && owner.href !== "/dashboard" && owner.href !== "/portal" && !allowed(me.permissions, owner);
  const logout = async () => {
    await post("/api/auth/logout");
    router.replace("/login");
    router.refresh();
  };
  const switchSchool = async (id: string) => {
    await post("/api/auth/switch-school", { schoolId: id });
    window.location.reload();
  };

  const sidebar = (
    <nav className="flex h-full flex-col" aria-label="Application">
      <Link href="/" className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
        {me.school?.logoFileId ? <img src={`/api/files/public/${me.school.logoFileId}`} alt="" className="size-9 rounded-lg" /> : <span className="grid size-9 place-items-center rounded-lg bg-white/10 font-bold">S</span>}
        <span className="text-sm leading-tight font-semibold">{me.school?.name ?? "Smart School"}</span>
      </Link>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {visible.map((g) => (
          <div key={g.label}>
            {visible.length > 1 && <p className="mb-1 px-3 text-[11px] font-semibold tracking-wider text-brand-300 uppercase">{g.label}</p>}
            {g.items.map((i) => (
              <Link key={i.href} href={i.href} aria-current={isActive(i) ? "page" : undefined}
                className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors", isActive(i) ? "bg-white/15 font-semibold text-white" : "text-brand-100 hover:bg-white/10 hover:text-white")}>
                <Icon name={i.icon} className="size-4" /> {i.label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <div className="border-t border-white/10 p-3">
        <Link href={me.permissions.some((p) => p.startsWith("portal.")) ? "/portal/profile" : "/dashboard/profile"} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-100 hover:bg-white/10">
          <UserCircle className="size-4" /> My profile & security
        </Link>
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-100 hover:bg-white/10"><LogOut className="size-4" /> Sign out</button>
      </div>
    </nav>
  );

  return (
    <MeCtx.Provider value={me}>
      <div className="min-h-screen lg:pl-64">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 bg-brand-900 text-white lg:block">{sidebar}</aside>
        {open && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-72 bg-brand-900 text-white shadow-xl">
              <button onClick={() => setOpen(false)} className="absolute top-4 right-3 p-1 text-brand-200" aria-label="Close menu"><X className="size-5" /></button>
              {sidebar}
            </aside>
          </div>
        )}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-slate-100 lg:hidden" aria-label="Open menu"><Menu className="size-5" /></button>
          <div className="min-w-0 flex-1">{portalTop}</div>
          {me.schools && me.schools.length > 1 && (
            <select className="input hidden h-9 w-56 py-1 sm:block" value={me.school?.id} onChange={(e) => switchSchool(e.target.value)} aria-label="Active school">
              {me.schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          <Inbox />
          <div className="hidden text-right sm:block">
            <p className="text-sm leading-tight font-medium">{me.name}</p>
            <p className="text-xs text-slate-500">{me.roles.map((r) => r.replace("_", " ").toLowerCase()).join(", ")}</p>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6">
          {denied ? (
            <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
              <p className="text-lg font-semibold">You don&apos;t have access to {owner.label}</p>
              <p className="mt-2 text-sm text-slate-500">Your role does not include this permission. Ask your administrator if you need it.</p>
              <Link href={all[0]?.href ?? "/"} className="mt-4 inline-block text-sm font-medium text-brand-700 hover:underline">Go to home</Link>
            </div>
          ) : children}
        </main>
      </div>
    </MeCtx.Provider>
  );
}
