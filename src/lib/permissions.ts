// Shared between server and client (client uses it only to hide UI; the server enforces).
export const PERMISSIONS = {
  "school.manage": "Manage schools and branches (super admin)",
  "integrations.manage": "Manage payment / messaging credentials",
  "roles.manage": "Edit role permissions",
  "settings.manage": "Edit school settings",
  "audit.read": "View audit logs",
  "users.manage": "Create and manage staff user accounts",
  "academics.read": "View classes, sections, subjects",
  "academics.manage": "Manage academic years, classes, sections, subjects, assignments, timetable",
  "students.read": "View all students",
  "students.read.assigned": "View students in assigned sections",
  "students.write": "Create / edit students",
  "parents.read": "View parents",
  "parents.write": "Create / edit parents",
  "staff.read": "View staff",
  "staff.write": "Manage staff",
  "admissions.read": "View admission applications",
  "admissions.manage": "Review / approve / enrol admissions",
  "enquiries.manage": "Manage enquiries",
  "fees.read": "View invoices and payments",
  "fees.manage": "Configure fee categories, structures, discounts; generate invoices",
  "payments.record": "Record offline payments",
  "payments.refund": "Issue refunds",
  "attendance.mark": "Mark attendance for assigned sections",
  "attendance.manage": "Correct any attendance, view all reports",
  "exams.manage": "Configure examinations",
  "marks.enter": "Enter marks for assigned subjects",
  "exams.approve": "Approve and publish results",
  "results.read": "View results / report cards",
  "announcements.manage": "Create and publish announcements",
  "homework.manage": "Create homework",
  "notifications.manage": "View notification engine, templates, retry",
  "cms.manage": "Edit public website content",
  "reports.read": "View and export reports",
  "leave.apply": "Apply for leave",
  "leave.approve": "Approve leave",
  "portal.parent": "Parent portal",
  "portal.student": "Student portal",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export const ROLE_KEYS = ["SUPER_ADMIN", "SCHOOL_ADMIN", "RECEPTIONIST", "TEACHER", "ACCOUNTANT", "PARENT", "STUDENT"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

const ALL = Object.keys(PERMISSIONS) as PermissionKey[];

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  SUPER_ADMIN: ALL.filter((p) => !p.startsWith("portal.") && p !== "students.read.assigned"),
  SCHOOL_ADMIN: ALL.filter(
    (p) => !["school.manage", "integrations.manage", "roles.manage", "portal.parent", "portal.student", "students.read.assigned"].includes(p),
  ),
  RECEPTIONIST: [
    "academics.read", "students.read", "students.write", "parents.read", "parents.write",
    "admissions.read", "admissions.manage", "enquiries.manage", "fees.read", "payments.record", "leave.apply",
  ],
  TEACHER: [
    "academics.read", "students.read.assigned", "attendance.mark", "marks.enter", "results.read",
    "homework.manage", "leave.apply",
  ],
  ACCOUNTANT: [
    "academics.read", "students.read", "parents.read", "fees.read", "fees.manage", "payments.record",
    "payments.refund", "reports.read", "leave.apply",
  ],
  PARENT: ["portal.parent"],
  STUDENT: ["portal.student"],
};

export const ROLE_LABELS: Record<RoleKey, string> = {
  SUPER_ADMIN: "Super Administrator",
  SCHOOL_ADMIN: "School Administrator",
  RECEPTIONIST: "Receptionist",
  TEACHER: "Teacher",
  ACCOUNTANT: "Accountant",
  PARENT: "Parent",
  STUDENT: "Student",
};
