import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { assertCanViewStudent, teacherSectionIds, currentEnrollment } from "../access";
import { audit } from "../audit";
import { hasPermission, type Ctx } from "../http";
import { currentAcademicYear } from "../school";
import { nextCounter, pad } from "../counters";
import { studentSchema } from "@/lib/schemas";
import { assignRole, createActivationLink, uniqueUsername } from "./users";
import { digits } from "./admissions";
import { studentSummary } from "./attendance";
import { balanceOf } from "./fees";

export async function listStudents(ctx: Ctx, f: { q?: string; classId?: string; sectionId?: string; status?: string; skip: number; take: number }) {
  const year = await currentAcademicYear(ctx.schoolId);
  const enrWhere: Prisma.StudentEnrollmentWhereInput = { academicYearId: year.id };
  if (f.sectionId) enrWhere.sectionId = f.sectionId;
  if (f.classId) enrWhere.section = { classId: f.classId };
  if (!hasPermission(ctx, ["students.read", "fees.read"])) {
    const mine = await teacherSectionIds(ctx);
    enrWhere.sectionId = f.sectionId && mine.includes(f.sectionId) ? f.sectionId : { in: mine };
  }
  const where: Prisma.StudentWhereInput = {
    schoolId: ctx.schoolId,
    deletedAt: null,
    status: (f.status as Prisma.StudentWhereInput["status"]) ?? undefined,
    enrollments: { some: enrWhere },
    OR: f.q
      ? [
          { firstName: { contains: f.q, mode: "insensitive" } },
          { lastName: { contains: f.q, mode: "insensitive" } },
          { admissionNo: { contains: f.q, mode: "insensitive" } },
          { parents: { some: { parent: { phone: { contains: f.q } } } } },
        ]
      : undefined,
  };
  const [items, total] = await Promise.all([
    db.student.findMany({
      where, skip: f.skip, take: f.take, orderBy: [{ firstName: "asc" }],
      include: {
        enrollments: { where: { academicYearId: year.id }, include: { section: { include: { class: true } } } },
        parents: { include: { parent: { select: { name: true, phone: true } } }, where: { isPrimary: true } },
      },
    }),
    db.student.count({ where }),
  ]);
  return {
    total,
    items: items.map((s) => ({
      id: s.id, admissionNo: s.admissionNo, name: `${s.firstName} ${s.lastName}`, gender: s.gender, status: s.status,
      className: s.enrollments[0] ? `${s.enrollments[0].section.class.name} - ${s.enrollments[0].section.name}` : "—",
      rollNo: s.enrollments[0]?.rollNo, parentName: s.parents[0]?.parent.name, parentPhone: s.parents[0]?.parent.phone,
    })),
  };
}

export async function studentProfile(ctx: Ctx, id: string) {
  const s = await assertCanViewStudent(ctx, id);
  const year = await currentAcademicYear(ctx.schoolId);
  const [enr, parents, attendance, invoices] = await Promise.all([
    currentEnrollment(id, ctx.schoolId),
    db.studentParent.findMany({ where: { studentId: id }, include: { parent: true } }),
    studentSummary(id, year.startDate, new Date()),
    hasPermission(ctx, ["fees.read", "students.read"]) ? db.studentInvoice.findMany({ where: { studentId: id }, orderBy: { dueDate: "desc" } }) : [],
  ]);
  const canSeeContacts = hasPermission(ctx, ["parents.read", "students.read"]);
  return {
    ...s,
    enrollment: enr,
    parents: parents.map((p) => ({
      id: p.parent.id, name: p.parent.name, relation: p.relation, isPrimary: p.isPrimary,
      phone: canSeeContacts ? p.parent.phone : undefined, email: canSeeContacts ? p.parent.email : undefined,
      whatsappOptIn: p.parent.whatsappOptIn, occupation: p.parent.occupation,
    })),
    attendance,
    invoices: invoices.map((i) => ({ ...i, balance: balanceOf(i) })),
  };
}

/** Walk-in registration by the office (bypassing the online admission flow). */
export async function registerStudent(ctx: Ctx, raw: z.input<typeof studentSchema>) {
  const input = studentSchema.parse(raw);
  const year = await currentAcademicYear(ctx.schoolId);
  const section = await db.section.findFirst({ where: { id: input.sectionId, schoolId: ctx.schoolId, class: { academicYearId: year.id } } });
  if (!section) throw badRequest("Invalid section");
  if ((await db.studentEnrollment.count({ where: { sectionId: section.id } })) >= section.capacity) throw conflict("Section is full");
  const school = await db.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });

  return db.$transaction(async (tx) => {
    const yr = year.startDate.getUTCFullYear();
    const admissionNo = `${school.code}${yr}${pad(await nextCounter(tx, ctx.schoolId, `STU-${yr}`), 4)}`;
    const su = await tx.user.create({ data: { schoolId: ctx.schoolId, username: await uniqueUsername(tx, admissionNo), name: `${input.firstName} ${input.lastName}` } });
    await assignRole(tx, su.id, "STUDENT", ctx.schoolId);
    const student = await tx.student.create({
      data: {
        schoolId: ctx.schoolId, userId: su.id, admissionNo, firstName: input.firstName, lastName: input.lastName, dob: new Date(input.dob),
        gender: input.gender, bloodGroup: input.bloodGroup, nationality: input.nationality, address: input.address,
      },
    });
    const maxRoll = await tx.studentEnrollment.aggregate({ where: { sectionId: section.id }, _max: { rollNo: true } });
    await tx.studentEnrollment.create({
      data: { schoolId: ctx.schoolId, studentId: student.id, academicYearId: year.id, sectionId: section.id, rollNo: input.rollNo ?? (maxRoll._max.rollNo ?? 0) + 1 },
    });
    const phone = digits(input.parent.phone);
    let parent = await tx.parent.findUnique({ where: { schoolId_phone: { schoolId: ctx.schoolId, phone } } });
    let activationLink: string | null = null;
    if (!parent) {
      const emailFree = input.parent.email ? !(await tx.user.findUnique({ where: { email: input.parent.email.toLowerCase() } })) : false;
      const pu = await tx.user.create({
        data: { schoolId: ctx.schoolId, username: await uniqueUsername(tx, phone), name: input.parent.name, phone, email: emailFree ? input.parent.email!.toLowerCase() : null },
      });
      await assignRole(tx, pu.id, "PARENT", ctx.schoolId);
      parent = await tx.parent.create({
        data: {
          schoolId: ctx.schoolId, userId: pu.id, name: input.parent.name, phone, whatsappNumber: input.parent.whatsappNumber ? digits(input.parent.whatsappNumber) : phone,
          email: input.parent.email, occupation: input.parent.occupation, whatsappOptIn: input.parent.whatsappOptIn, optInAt: input.parent.whatsappOptIn ? new Date() : null,
        },
      });
      activationLink = await createActivationLink(tx, pu.id);
    }
    await tx.studentParent.create({ data: { studentId: student.id, parentId: parent.id, relation: input.parent.relation, isPrimary: true } });
    await audit(ctx, "student.register", "Student", student.id, { after: { admissionNo, sectionId: section.id } }, tx);
    return { studentId: student.id, admissionNo, activationLink, parentExisting: !activationLink };
  });
}

export async function updateStudent(
  ctx: Ctx,
  id: string,
  input: Partial<{ firstName: string; lastName: string; bloodGroup: string | null; address: string | null; status: "ACTIVE" | "INACTIVE" | "ALUMNI" | "TRANSFERRED"; sectionId: string; rollNo: number }>,
) {
  const s = await db.student.findFirst({ where: { id, schoolId: ctx.schoolId, deletedAt: null } });
  if (!s) throw notFound();
  const { sectionId, rollNo, ...rest } = input;
  await db.$transaction(async (tx) => {
    await tx.student.update({ where: { id }, data: rest });
    if (sectionId || rollNo) {
      const year = await currentAcademicYear(ctx.schoolId);
      await tx.studentEnrollment.update({
        where: { studentId_academicYearId: { studentId: id, academicYearId: year.id } },
        data: { sectionId, rollNo },
      });
    }
    if (input.status && input.status !== "ACTIVE" && s.userId) await tx.user.update({ where: { id: s.userId }, data: { isActive: false } });
    await audit(ctx, "student.update", "Student", id, { before: s, after: input }, tx);
  });
}

export async function updateParent(ctx: Ctx, id: string, input: Partial<{ name: string; phone: string; whatsappNumber: string | null; email: string | null; occupation: string | null; address: string | null; whatsappOptIn: boolean }>) {
  const p = await db.parent.findFirst({ where: { id, schoolId: ctx.schoolId, deletedAt: null } });
  if (!p) throw notFound();
  const data: Prisma.ParentUpdateInput = { ...input };
  if (input.phone) data.phone = digits(input.phone);
  if (input.whatsappNumber) data.whatsappNumber = digits(input.whatsappNumber);
  if (input.whatsappOptIn !== undefined && input.whatsappOptIn !== p.whatsappOptIn) data.optInAt = input.whatsappOptIn ? new Date() : null;
  await audit(ctx, "parent.update", "Parent", id, { before: p, after: input });
  return db.parent.update({ where: { id }, data });
}

export async function listParents(ctx: Ctx, f: { q?: string; skip: number; take: number }) {
  const where: Prisma.ParentWhereInput = {
    schoolId: ctx.schoolId, deletedAt: null,
    OR: f.q ? [{ name: { contains: f.q, mode: "insensitive" } }, { phone: { contains: f.q } }, { email: { contains: f.q, mode: "insensitive" } }] : undefined,
  };
  const [items, total] = await Promise.all([
    db.parent.findMany({ where, skip: f.skip, take: f.take, orderBy: { name: "asc" }, include: { students: { include: { student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } } } }, user: { select: { lastLoginAt: true, passwordHash: true } } } }),
    db.parent.count({ where }),
  ]);
  return {
    total,
    items: items.map(({ user, ...p }) => ({ ...p, accountActivated: !!user?.passwordHash, lastLoginAt: user?.lastLoginAt })),
  };
}

export async function resendActivation(ctx: Ctx, parentId: string) {
  const p = await db.parent.findFirst({ where: { id: parentId, schoolId: ctx.schoolId }, include: { user: true } });
  if (!p?.userId) throw notFound();
  const link = await createActivationLink(db, p.userId, p.user?.passwordHash ? "RESET_PASSWORD" : "ACTIVATE");
  await audit(ctx, "parent.activation_link", "Parent", parentId);
  return { link };
}
