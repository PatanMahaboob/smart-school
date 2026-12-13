import { db } from "./db";
import { forbidden, notFound } from "./errors";
import { hasPermission, type Ctx } from "./http";
import { currentAcademicYear } from "./school";

export async function teacherOf(ctx: Ctx) {
  const staff = await db.staff.findFirst({ where: { userId: ctx.user.id, schoolId: ctx.schoolId }, include: { teacher: true } });
  return staff?.teacher ?? null;
}

/** Sections a teacher is attached to (class teacher or subject assignment). */
export async function teacherSectionIds(ctx: Ctx) {
  const t = await teacherOf(ctx);
  if (!t) return [];
  const [ct, as] = await Promise.all([
    db.section.findMany({ where: { classTeacherId: t.id, deletedAt: null }, select: { id: true } }),
    db.teacherAssignment.findMany({ where: { teacherId: t.id }, select: { sectionId: true } }),
  ]);
  return [...new Set([...ct.map((s) => s.id), ...as.map((a) => a.sectionId)])];
}

export async function parentOf(ctx: Ctx) {
  return db.parent.findFirst({ where: { userId: ctx.user.id, schoolId: ctx.schoolId, deletedAt: null } });
}

export async function guardianStudentIds(ctx: Ctx) {
  const p = await parentOf(ctx);
  if (!p) return [];
  const links = await db.studentParent.findMany({ where: { parentId: p.id }, select: { studentId: true } });
  return links.map((l) => l.studentId);
}

export async function ownStudent(ctx: Ctx) {
  return db.student.findFirst({ where: { userId: ctx.user.id, schoolId: ctx.schoolId, deletedAt: null } });
}

/**
 * Central authorization for any per-student resource. Staff with school-wide access pass on tenant
 * match; teachers only for their sections; parents only for linked children; students only self.
 * Returns 404 (not 403) for other tenants / unrelated children to avoid leaking existence.
 */
export async function assertCanViewStudent(ctx: Ctx, studentId: string) {
  const s = await db.student.findFirst({ where: { id: studentId, schoolId: ctx.schoolId, deletedAt: null } });
  if (!s) throw notFound("Student not found");
  if (hasPermission(ctx, ["students.read", "fees.read", "attendance.manage", "exams.approve"])) return s;
  if (hasPermission(ctx, "students.read.assigned")) {
    const year = await currentAcademicYear(ctx.schoolId);
    const enr = await db.studentEnrollment.findFirst({ where: { studentId, academicYearId: year.id } });
    if (enr && (await teacherSectionIds(ctx)).includes(enr.sectionId)) return s;
  }
  if (hasPermission(ctx, "portal.parent") && (await guardianStudentIds(ctx)).includes(studentId)) return s;
  if (hasPermission(ctx, "portal.student") && s.userId === ctx.user.id) return s;
  throw notFound("Student not found");
}

export async function assertTeacherOfSection(ctx: Ctx, sectionId: string) {
  if (hasPermission(ctx, "attendance.manage")) return;
  const ids = await teacherSectionIds(ctx);
  if (!ids.includes(sectionId)) throw forbidden("You are not assigned to this section");
}

/** Guardians of the given students as notification recipients (deduplicated per parent). */
export async function guardianRecipients(studentIds: string[]) {
  const links = await db.studentParent.findMany({
    where: { studentId: { in: studentIds }, parent: { deletedAt: null } },
    include: { parent: { include: { user: { select: { email: true } } } }, student: true },
  });
  return links.map((l) => ({
    studentId: l.studentId,
    student: l.student,
    parentId: l.parentId,
    recipient: {
      userId: l.parent.userId,
      name: l.parent.name,
      phone: l.parent.whatsappNumber ?? l.parent.phone,
      email: l.parent.email ?? l.parent.user?.email ?? null,
      whatsappOptIn: l.parent.whatsappOptIn,
    },
  }));
}

export async function currentEnrollment(studentId: string, schoolId: string) {
  const year = await currentAcademicYear(schoolId);
  return db.studentEnrollment.findFirst({
    where: { studentId, academicYearId: year.id },
    include: { section: { include: { class: true } } },
  });
}
