import { db } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { audit } from "../audit";
import type { Ctx } from "../http";
import { currentAcademicYear } from "../school";

export async function structure(ctx: Ctx, academicYearId?: string) {
  const year = academicYearId
    ? await db.academicYear.findFirst({ where: { id: academicYearId, schoolId: ctx.schoolId } })
    : await currentAcademicYear(ctx.schoolId).catch(() => null);
  const [years, subjects, classes, teachers] = await Promise.all([
    db.academicYear.findMany({ where: { schoolId: ctx.schoolId }, orderBy: { startDate: "desc" } }),
    db.subject.findMany({ where: { schoolId: ctx.schoolId, deletedAt: null }, orderBy: { name: "asc" } }),
    year
      ? db.class.findMany({
          where: { academicYearId: year.id, deletedAt: null },
          orderBy: { numericLevel: "asc" },
          include: {
            subjects: { include: { subject: true } },
            sections: {
              where: { deletedAt: null }, orderBy: { name: "asc" },
              include: {
                classTeacher: { include: { staff: { select: { name: true } } } },
                assignments: { include: { teacher: { include: { staff: { select: { name: true } } } } } },
                _count: { select: { enrollments: { where: { academicYearId: year.id } } } },
              },
            },
          },
        })
      : [],
    db.teacher.findMany({ where: { schoolId: ctx.schoolId, staff: { isActive: true, deletedAt: null } }, include: { staff: { select: { name: true, employeeId: true } } } }),
  ]);
  return { year, years, subjects, classes, teachers: teachers.map((t) => ({ id: t.id, name: t.staff.name, employeeId: t.staff.employeeId })) };
}

export async function createYear(ctx: Ctx, input: { name: string; startDate: Date; endDate: Date; isCurrent: boolean; copyFromYearId?: string }) {
  if (input.endDate <= input.startDate) throw badRequest("End date must be after start date");
  return db.$transaction(async (tx) => {
    if (input.isCurrent) await tx.academicYear.updateMany({ where: { schoolId: ctx.schoolId }, data: { isCurrent: false } });
    const y = await tx.academicYear.create({ data: { schoolId: ctx.schoolId, name: input.name, startDate: input.startDate, endDate: input.endDate, isCurrent: input.isCurrent } });
    if (input.copyFromYearId) {
      // Roll the class/section/subject structure forward to the new year.
      const classes = await tx.class.findMany({ where: { academicYearId: input.copyFromYearId, schoolId: ctx.schoolId, deletedAt: null }, include: { sections: { where: { deletedAt: null } }, subjects: true } });
      for (const c of classes) {
        await tx.class.create({
          data: {
            schoolId: ctx.schoolId, academicYearId: y.id, branchId: c.branchId, name: c.name, numericLevel: c.numericLevel,
            sections: { create: c.sections.map((s) => ({ schoolId: ctx.schoolId, name: s.name, capacity: s.capacity })) },
            subjects: { create: c.subjects.map((s) => ({ subjectId: s.subjectId })) },
          },
        });
      }
    }
    await audit(ctx, "academic_year.create", "AcademicYear", y.id, { after: input }, tx);
    return y;
  });
}

export async function setCurrentYear(ctx: Ctx, id: string) {
  const y = await db.academicYear.findFirst({ where: { id, schoolId: ctx.schoolId } });
  if (!y) throw notFound();
  await db.$transaction([
    db.academicYear.updateMany({ where: { schoolId: ctx.schoolId }, data: { isCurrent: false } }),
    db.academicYear.update({ where: { id }, data: { isCurrent: true } }),
  ]);
  await audit(ctx, "academic_year.set_current", "AcademicYear", id);
}

export async function createClass(ctx: Ctx, input: { academicYearId: string; name: string; numericLevel: number; sections: string[]; subjectIds: string[]; branchId?: string }) {
  const y = await db.academicYear.findFirst({ where: { id: input.academicYearId, schoolId: ctx.schoolId } });
  if (!y) throw badRequest("Invalid academic year");
  const c = await db.class.create({
    data: {
      schoolId: ctx.schoolId, academicYearId: y.id, name: input.name, numericLevel: input.numericLevel, branchId: input.branchId,
      sections: { create: [...new Set(input.sections.map((s) => s.trim().toUpperCase()).filter(Boolean))].map((name) => ({ schoolId: ctx.schoolId, name })) },
      subjects: { create: input.subjectIds.map((subjectId) => ({ subjectId })) },
    },
  });
  await audit(ctx, "class.create", "Class", c.id, { after: input });
  return c;
}

export async function updateClassSubjects(ctx: Ctx, classId: string, subjectIds: string[]) {
  const c = await db.class.findFirst({ where: { id: classId, schoolId: ctx.schoolId } });
  if (!c) throw notFound();
  await db.$transaction([
    db.classSubject.deleteMany({ where: { classId } }),
    db.classSubject.createMany({ data: subjectIds.map((subjectId) => ({ classId, subjectId })) }),
  ]);
}

export async function addSection(ctx: Ctx, classId: string, name: string, capacity: number) {
  const c = await db.class.findFirst({ where: { id: classId, schoolId: ctx.schoolId } });
  if (!c) throw notFound();
  return db.section.create({ data: { schoolId: ctx.schoolId, classId, name: name.trim().toUpperCase(), capacity } });
}

export async function updateSection(ctx: Ctx, sectionId: string, input: { classTeacherId?: string | null; capacity?: number }) {
  const s = await db.section.findFirst({ where: { id: sectionId, schoolId: ctx.schoolId } });
  if (!s) throw notFound();
  if (input.classTeacherId) {
    const t = await db.teacher.findFirst({ where: { id: input.classTeacherId, schoolId: ctx.schoolId } });
    if (!t) throw badRequest("Invalid teacher");
  }
  await audit(ctx, "section.update", "Section", sectionId, { before: s, after: input });
  return db.section.update({ where: { id: sectionId }, data: input });
}

export async function assignTeacher(ctx: Ctx, input: { sectionId: string; subjectId: string; teacherId: string | null }) {
  const s = await db.section.findFirst({ where: { id: input.sectionId, schoolId: ctx.schoolId } });
  if (!s) throw notFound();
  if (!input.teacherId) {
    await db.teacherAssignment.deleteMany({ where: { sectionId: input.sectionId, subjectId: input.subjectId } });
    return null;
  }
  const t = await db.teacher.findFirst({ where: { id: input.teacherId, schoolId: ctx.schoolId } });
  if (!t) throw badRequest("Invalid teacher");
  const r = await db.teacherAssignment.upsert({
    where: { sectionId_subjectId: { sectionId: input.sectionId, subjectId: input.subjectId } },
    update: { teacherId: input.teacherId },
    create: { schoolId: ctx.schoolId, ...input, teacherId: input.teacherId },
  });
  await audit(ctx, "teacher.assign", "TeacherAssignment", r.id, { after: input });
  return r;
}

export async function createSubject(ctx: Ctx, input: { name: string; code: string }) {
  return db.subject.create({ data: { schoolId: ctx.schoolId, name: input.name, code: input.code.toUpperCase() } });
}

// ── Timetable ──

export async function sectionTimetable(ctx: Ctx, sectionId: string) {
  const s = await db.section.findFirst({ where: { id: sectionId, schoolId: ctx.schoolId }, include: { class: { include: { subjects: { include: { subject: true } } } }, assignments: true } });
  if (!s) throw notFound();
  const rows = await db.timetable.findMany({ where: { sectionId }, include: { teacher: { include: { staff: { select: { name: true } } } } } });
  return { section: s, rows };
}

export async function setTimetableSlot(
  ctx: Ctx,
  input: { sectionId: string; dayOfWeek: number; period: number; startTime: string; endTime: string; subjectId: string | null },
) {
  const year = await currentAcademicYear(ctx.schoolId);
  const s = await db.section.findFirst({ where: { id: input.sectionId, schoolId: ctx.schoolId } });
  if (!s) throw notFound();
  if (!input.subjectId) {
    await db.timetable.deleteMany({ where: { sectionId: input.sectionId, dayOfWeek: input.dayOfWeek, period: input.period } });
    return null;
  }
  const teacherId = (await db.teacherAssignment.findFirst({ where: { sectionId: input.sectionId, subjectId: input.subjectId } }))?.teacherId ?? null;
  if (teacherId) {
    const clash = await db.timetable.findFirst({
      where: { teacherId, academicYearId: year.id, dayOfWeek: input.dayOfWeek, period: input.period, NOT: { sectionId: input.sectionId } },
      include: { section: { include: { class: true } } },
    });
    if (clash) throw conflict(`Teacher already has a class in period ${input.period} (${clash.section.class.name} - ${clash.section.name})`);
  }
  const data = { startTime: input.startTime, endTime: input.endTime, subjectId: input.subjectId, teacherId };
  return db.timetable.upsert({
    where: { sectionId_dayOfWeek_period: { sectionId: input.sectionId, dayOfWeek: input.dayOfWeek, period: input.period } },
    update: data,
    create: { ...data, schoolId: ctx.schoolId, academicYearId: year.id, sectionId: input.sectionId, dayOfWeek: input.dayOfWeek, period: input.period },
  });
}
