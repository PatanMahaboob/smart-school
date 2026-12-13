import { Prisma, StaffType, AttendanceStatus } from "@prisma/client";
import { db } from "../db";
import { badRequest, notFound, forbidden } from "../errors";
import { audit } from "../audit";
import { hasPermission, type Ctx } from "../http";
import { assignRole, createActivationLink, uniqueUsername } from "./users";
import { nextCounter, pad } from "../counters";
import type { RoleKey } from "@/lib/permissions";
import { dateOnly } from "../school";

const STAFF_ROLES: RoleKey[] = ["SCHOOL_ADMIN", "RECEPTIONIST", "TEACHER", "ACCOUNTANT"];

export async function listStaff(ctx: Ctx, f: { q?: string; type?: StaffType }) {
  const items = await db.staff.findMany({
    where: {
      schoolId: ctx.schoolId, deletedAt: null, type: f.type,
      OR: f.q ? [{ name: { contains: f.q, mode: "insensitive" } }, { employeeId: { contains: f.q, mode: "insensitive" } }, { phone: { contains: f.q } }] : undefined,
    },
    orderBy: { name: "asc" },
    include: { teacher: { include: { assignments: true } }, user: { include: { roles: { include: { role: true } } } } },
  });
  return items.map(({ user, ...s }) => ({
    ...s,
    roles: user?.roles.filter((r) => r.schoolId === ctx.schoolId).map((r) => r.role.key) ?? [],
    hasLogin: !!user, activated: !!user?.passwordHash, username: user?.username,
  }));
}

export interface StaffInput {
  name: string; type: StaffType; designation: string; department?: string; qualifications?: string; phone: string; email?: string;
  address?: string; joinedOn: Date; roles: RoleKey[]; specialization?: string; bio?: string; showOnWebsite?: boolean;
}

export async function createStaff(ctx: Ctx, input: StaffInput) {
  if (input.roles.some((r) => !STAFF_ROLES.includes(r))) throw badRequest("Invalid role");
  if (input.roles.includes("SCHOOL_ADMIN") && !ctx.roles.includes("SUPER_ADMIN") && !ctx.roles.includes("SCHOOL_ADMIN")) throw forbidden();
  if (input.roles.length && !input.email) throw badRequest("Email is required for staff with a login");
  const res = await db.$transaction(async (tx) => {
    const employeeId = `EMP${pad(await nextCounter(tx, ctx.schoolId, "EMP"), 4)}`;
    let userId: string | null = null;
    let link: string | null = null;
    if (input.roles.length) {
      const u = await tx.user.create({
        data: { schoolId: ctx.schoolId, username: await uniqueUsername(tx, input.email!.split("@")[0]), email: input.email!.toLowerCase(), name: input.name, phone: input.phone },
      });
      for (const r of input.roles) await assignRole(tx, u.id, r, ctx.schoolId);
      userId = u.id;
      link = await createActivationLink(tx, u.id);
    }
    const staff = await tx.staff.create({
      data: {
        schoolId: ctx.schoolId, userId, employeeId, name: input.name, type: input.type, designation: input.designation, department: input.department,
        qualifications: input.qualifications, phone: input.phone, email: input.email, address: input.address, joinedOn: input.joinedOn,
      },
    });
    if (input.type === "TEACHING") {
      await tx.teacher.create({ data: { schoolId: ctx.schoolId, staffId: staff.id, specialization: input.specialization, bio: input.bio, showOnWebsite: !!input.showOnWebsite } });
    }
    await audit(ctx, "staff.create", "Staff", staff.id, { after: { ...input } }, tx);
    return { staffId: staff.id, employeeId, activationLink: link };
  });
  return res;
}

export async function updateStaff(ctx: Ctx, id: string, input: Partial<StaffInput> & { isActive?: boolean }) {
  const s = await db.staff.findFirst({ where: { id, schoolId: ctx.schoolId, deletedAt: null }, include: { teacher: true } });
  if (!s) throw notFound();
  const { roles, specialization, bio, showOnWebsite, ...rest } = input;
  await db.$transaction(async (tx) => {
    await tx.staff.update({ where: { id }, data: rest });
    if (s.teacher && (specialization !== undefined || bio !== undefined || showOnWebsite !== undefined)) {
      await tx.teacher.update({ where: { id: s.teacher.id }, data: { specialization, bio, showOnWebsite } });
    }
    if (roles && s.userId) {
      if (roles.some((r) => !STAFF_ROLES.includes(r))) throw badRequest("Invalid role");
      const ids = await tx.role.findMany({ where: { key: { in: STAFF_ROLES } } });
      await tx.userRole.deleteMany({ where: { userId: s.userId, schoolId: ctx.schoolId, roleId: { in: ids.map((r) => r.id) } } });
      for (const r of roles) await assignRole(tx, s.userId, r, ctx.schoolId);
    }
    if (input.isActive === false && s.userId) {
      await tx.user.update({ where: { id: s.userId }, data: { isActive: false } });
      await tx.session.deleteMany({ where: { userId: s.userId } });
    }
    await audit(ctx, "staff.update", "Staff", id, { before: s, after: input }, tx);
  });
}

// ── Staff attendance & leave ──

export async function markStaffAttendance(ctx: Ctx, date: string, entries: { staffId: string; status: AttendanceStatus }[]) {
  const d = dateOnly(date);
  const ids = await db.staff.count({ where: { id: { in: entries.map((e) => e.staffId) }, schoolId: ctx.schoolId } });
  if (ids !== entries.length) throw badRequest("Invalid staff");
  await db.$transaction(
    entries.map((e) =>
      db.staffAttendance.upsert({
        where: { staffId_date: { staffId: e.staffId, date: d } },
        update: { status: e.status, markedById: ctx.user.id },
        create: { schoolId: ctx.schoolId, staffId: e.staffId, date: d, status: e.status, markedById: ctx.user.id },
      }),
    ),
  );
  return { saved: entries.length };
}

export async function staffAttendanceDay(ctx: Ctx, date: string) {
  const d = dateOnly(date);
  const staff = await db.staff.findMany({ where: { schoolId: ctx.schoolId, isActive: true, deletedAt: null }, orderBy: { name: "asc" } });
  const att = await db.staffAttendance.findMany({ where: { schoolId: ctx.schoolId, date: d } });
  const leaves = await db.leaveApplication.findMany({ where: { schoolId: ctx.schoolId, status: "APPROVED", fromDate: { lte: d }, toDate: { gte: d } } });
  return staff.map((s) => ({
    id: s.id, name: s.name, employeeId: s.employeeId, designation: s.designation,
    status: att.find((a) => a.staffId === s.id)?.status ?? (leaves.some((l) => l.staffId === s.id) ? "LEAVE" : null),
    onApprovedLeave: leaves.some((l) => l.staffId === s.id),
  }));
}

async function myStaff(ctx: Ctx) {
  const s = await db.staff.findFirst({ where: { userId: ctx.user.id, schoolId: ctx.schoolId } });
  if (!s) throw forbidden("No staff profile linked to your account");
  return s;
}

export async function applyLeave(ctx: Ctx, input: { leaveType: string; fromDate: Date; toDate: Date; reason: string }) {
  const s = await myStaff(ctx);
  if (input.toDate < input.fromDate) throw badRequest("End date must be on or after start date");
  const overlap = await db.leaveApplication.findFirst({
    where: { staffId: s.id, status: { in: ["PENDING", "APPROVED"] }, fromDate: { lte: input.toDate }, toDate: { gte: input.fromDate } },
  });
  if (overlap) throw badRequest("You already have a leave application covering these dates");
  return db.leaveApplication.create({ data: { ...input, schoolId: ctx.schoolId, staffId: s.id } });
}

export async function listLeave(ctx: Ctx, f: { status?: string; mine?: boolean }) {
  const where: Prisma.LeaveApplicationWhereInput = { schoolId: ctx.schoolId, status: f.status as Prisma.LeaveApplicationWhereInput["status"] };
  if (f.mine || !hasPermission(ctx, "leave.approve")) where.staffId = (await myStaff(ctx)).id;
  return db.leaveApplication.findMany({ where, orderBy: { createdAt: "desc" }, take: 200, include: { staff: { select: { name: true, employeeId: true, designation: true } } } });
}

export async function reviewLeave(ctx: Ctx, id: string, status: "APPROVED" | "REJECTED", note?: string) {
  const l = await db.leaveApplication.findFirst({ where: { id, schoolId: ctx.schoolId } });
  if (!l) throw notFound();
  if (l.status !== "PENDING") throw badRequest("Leave has already been reviewed");
  const own = await db.staff.findFirst({ where: { userId: ctx.user.id, id: l.staffId } });
  if (own) throw forbidden("You cannot approve your own leave");
  await audit(ctx, `leave.${status.toLowerCase()}`, "LeaveApplication", id, { after: { note } });
  return db.leaveApplication.update({ where: { id }, data: { status, reviewNote: note, reviewedById: ctx.user.id } });
}

export async function cancelLeave(ctx: Ctx, id: string) {
  const s = await myStaff(ctx);
  const l = await db.leaveApplication.findFirst({ where: { id, staffId: s.id, status: "PENDING" } });
  if (!l) throw notFound();
  return db.leaveApplication.update({ where: { id }, data: { status: "CANCELLED" } });
}

export async function resendStaffActivation(ctx: Ctx, staffId: string) {
  const s = await db.staff.findFirst({ where: { id: staffId, schoolId: ctx.schoolId }, include: { user: true } });
  if (!s?.userId) throw notFound("Staff has no login");
  return { link: await createActivationLink(db, s.userId, s.user?.passwordHash ? "RESET_PASSWORD" : "ACTIVATE") };
}
