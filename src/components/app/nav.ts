import type { PermissionKey } from "@/lib/permissions";

export type NavItem = { href: string; label: string; icon: string; any?: PermissionKey[] };
export type NavGroup = { label: string; items: NavItem[] };

export const STAFF_NAV: NavGroup[] = [
  { label: "Overview", items: [{ href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard" }] },
  {
    label: "Admissions",
    items: [
      { href: "/dashboard/admissions", label: "Applications", icon: "FileText", any: ["admissions.read"] },
      { href: "/dashboard/enquiries", label: "Enquiries", icon: "MessageSquare", any: ["enquiries.manage"] },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/dashboard/students", label: "Students", icon: "GraduationCap", any: ["students.read", "students.read.assigned"] },
      { href: "/dashboard/parents", label: "Parents", icon: "Users", any: ["parents.read"] },
      { href: "/dashboard/staff", label: "Staff", icon: "Briefcase", any: ["staff.read", "staff.write"] },
      { href: "/dashboard/leave", label: "Leave", icon: "CalendarOff", any: ["leave.apply", "leave.approve"] },
    ],
  },
  {
    label: "Academics",
    items: [
      { href: "/dashboard/academics", label: "Classes & subjects", icon: "School", any: ["academics.manage"] },
      { href: "/dashboard/timetable", label: "Timetable", icon: "Clock", any: ["academics.read", "academics.manage"] },
      { href: "/dashboard/attendance", label: "Attendance", icon: "CalendarCheck", any: ["attendance.mark", "attendance.manage"] },
      { href: "/dashboard/exams", label: "Examinations", icon: "ClipboardList", any: ["exams.manage", "exams.approve", "marks.enter"] },
      { href: "/dashboard/homework", label: "Homework", icon: "BookOpen", any: ["homework.manage"] },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/dashboard/fees", label: "Invoices", icon: "Receipt", any: ["fees.read"] },
      { href: "/dashboard/fees/payments", label: "Payments", icon: "Wallet", any: ["fees.read"] },
      { href: "/dashboard/fees/setup", label: "Fee setup", icon: "Settings2", any: ["fees.manage"] },
    ],
  },
  {
    label: "Communication",
    items: [
      { href: "/dashboard/announcements", label: "Announcements", icon: "Megaphone", any: ["announcements.manage"] },
      { href: "/dashboard/notifications", label: "Notifications", icon: "BellRing", any: ["notifications.manage"] },
    ],
  },
  { label: "Insights", items: [{ href: "/dashboard/reports", label: "Reports", icon: "BarChart3", any: ["reports.read", "fees.read", "attendance.manage", "admissions.read"] }] },
  { label: "Website", items: [{ href: "/dashboard/cms", label: "Website CMS", icon: "Globe", any: ["cms.manage"] }] },
  {
    label: "System",
    items: [
      { href: "/dashboard/settings", label: "School settings", icon: "Settings", any: ["settings.manage"] },
      { href: "/dashboard/settings/integrations", label: "Integrations", icon: "Plug", any: ["integrations.manage"] },
      { href: "/dashboard/settings/roles", label: "Roles & permissions", icon: "ShieldCheck", any: ["roles.manage"] },
      { href: "/dashboard/settings/schools", label: "Schools & branches", icon: "Building2", any: ["school.manage"] },
      { href: "/dashboard/audit", label: "Audit log", icon: "ScrollText", any: ["audit.read"] },
    ],
  },
];

export const PORTAL_NAV: NavItem[] = [
  { href: "/portal", label: "Overview", icon: "LayoutDashboard" },
  { href: "/portal/attendance", label: "Attendance", icon: "CalendarCheck" },
  { href: "/portal/fees", label: "Fees & payments", icon: "Wallet", any: ["portal.parent"] },
  { href: "/portal/results", label: "Results", icon: "Award" },
  { href: "/portal/homework", label: "Homework", icon: "BookOpen" },
  { href: "/portal/timetable", label: "Timetable", icon: "Clock" },
  { href: "/portal/announcements", label: "Announcements", icon: "Megaphone" },
  { href: "/portal/notifications", label: "Notifications", icon: "Bell" },
];

export const allowed = (perms: string[], item: NavItem) => !item.any || item.any.some((p) => perms.includes(p));
