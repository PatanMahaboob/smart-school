import { db } from "../db";
import { badRequest, forbidden, notFound } from "../errors";
import { teacherOf, assertCanViewStudent, currentEnrollment } from "../access";
import { notify } from "../notifications/engine";
import { hasPermission, type Ctx } from "../http";
import { currentAcademicYear } from "../school";
import { DateTime } from "luxon";

export async function createHomework(
  ctx: Ctx,
  input: { sectionId: string; subjectId: string; title: string; description: string; dueDate: Date; attachmentIds: string[]; allowSubmission: boolean },
) {
  const t = await teacherOf(ctx);
  if (!t) throw forbidden("Only teachers can assign homework");
  const assigned = await db.teacherAssignment.findFirst({ where: { teacherId: t.id, sectionId: input.sectionId, subjectId: input.subjectId } });
  if (!assigned && !hasPermission(ctx, "academics.manage")) throw forbidden("You do not teach this subject in this section");
  if (input.dueDate < new Date()) throw badRequest("Due date must be in the future");
  if (input.attachmentIds.length) {
    const n = await db.fileObject.count({ where: { id: { in: input.attachmentIds }, schoolId: ctx.schoolId } });
    if (n !== input.attachmentIds.length) throw badRequest("Invalid attachment");
  }
  const hw = await db.homework.create({ data: { ...input, schoolId: ctx.schoolId, teacherId: t.id } });

  // In-app alert for students and parents of the section.
  const year = await currentAcademicYear(ctx.schoolId);
  const enr = await db.studentEnrollment.findMany({
    where: { sectionId: input.sectionId, academicYearId: year.id },
    include: { student: { include: { user: true, parents: { include: { parent: true } } } } },
  });
  const subject = await db.subject.findUniqueOrThrow({ where: { id: input.subjectId } });
  for (const e of enr) {
    const recips = [
      ...(e.student.userId ? [{ userId: e.student.userId, name: e.student.firstName }] : []),
      ...e.student.parents.filter((p) => p.parent.userId).map((p) => ({ userId: p.parent.userId, name: p.parent.name })),
    ];
    await notify({
      schoolId: ctx.schoolId, eventType: "HOMEWORK_ASSIGNED", channels: ["IN_APP"], recipients: recips,
      variables: { studentName: e.student.firstName, subject: subject.name, title: hw.title, dueDate: DateTime.fromJSDate(hw.dueDate).toFormat("dd LLL") },
      relatedType: "Homework", relatedId: hw.id, dedupeKey: `homework:${hw.id}:${e.studentId}`,
    });
  }
  return hw;
}

export async function listHomeworkForStaff(ctx: Ctx, f: { sectionId?: string }) {
  const t = await teacherOf(ctx);
  const isAdmin = hasPermission(ctx, "academics.manage");
  if (!t && !isAdmin) throw forbidden();
  const items = await db.homework.findMany({
    where: { schoolId: ctx.schoolId, deletedAt: null, sectionId: f.sectionId, teacherId: isAdmin ? undefined : t!.id },
    orderBy: { dueDate: "desc" },
    take: 100,
    include: { _count: { select: { submissions: true } }, teacher: { include: { staff: { select: { name: true } } } } },
  });
  return enrich(items);
}

async function enrich<T extends { sectionId: string; subjectId: string }>(items: T[]) {
  const [sections, subjects] = await Promise.all([
    db.section.findMany({ where: { id: { in: items.map((i) => i.sectionId) } }, include: { class: true } }),
    db.subject.findMany({ where: { id: { in: items.map((i) => i.subjectId) } } }),
  ]);
  return items.map((i) => {
    const s = sections.find((x) => x.id === i.sectionId);
    return { ...i, sectionName: s ? `${s.class.name} - ${s.name}` : "", subjectName: subjects.find((x) => x.id === i.subjectId)?.name ?? "" };
  });
}

export async function homeworkForStudent(ctx: Ctx, studentId: string) {
  await assertCanViewStudent(ctx, studentId);
  const enr = await currentEnrollment(studentId, ctx.schoolId);
  if (!enr) return [];
  const items = await db.homework.findMany({
    where: { sectionId: enr.sectionId, deletedAt: null },
    orderBy: { dueDate: "desc" },
    take: 50,
    include: { submissions: { where: { studentId } }, teacher: { include: { staff: { select: { name: true } } } } },
  });
  return enrich(items);
}

export async function submitHomework(ctx: Ctx, homeworkId: string, input: { text?: string; attachmentIds: string[] }) {
  if (!hasPermission(ctx, "portal.student")) throw forbidden("Only students can submit homework");
  const student = await db.student.findFirst({ where: { userId: ctx.user.id, schoolId: ctx.schoolId } });
  if (!student) throw forbidden();
  const hw = await db.homework.findFirst({ where: { id: homeworkId, schoolId: ctx.schoolId, deletedAt: null } });
  if (!hw) throw notFound();
  const enr = await currentEnrollment(student.id, ctx.schoolId);
  if (enr?.sectionId !== hw.sectionId) throw notFound();
  if (!hw.allowSubmission) throw badRequest("Online submission is not enabled for this homework");
  if (!input.text && !input.attachmentIds.length) throw badRequest("Add an answer or attach a file");
  return db.homeworkSubmission.upsert({
    where: { homeworkId_studentId: { homeworkId, studentId: student.id } },
    update: { text: input.text, attachmentIds: input.attachmentIds, submittedAt: new Date(), status: "SUBMITTED" },
    create: { homeworkId, studentId: student.id, text: input.text, attachmentIds: input.attachmentIds },
  });
}

export async function homeworkSubmissions(ctx: Ctx, homeworkId: string) {
  const hw = await db.homework.findFirst({ where: { id: homeworkId, schoolId: ctx.schoolId }, include: { teacher: true } });
  if (!hw) throw notFound();
  const t = await teacherOf(ctx);
  if (hw.teacherId !== t?.id && !hasPermission(ctx, "academics.manage")) throw forbidden();
  const year = await currentAcademicYear(ctx.schoolId);
  const enr = await db.studentEnrollment.findMany({
    where: { sectionId: hw.sectionId, academicYearId: year.id },
    include: { student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } } },
    orderBy: { rollNo: "asc" },
  });
  const subs = await db.homeworkSubmission.findMany({ where: { homeworkId } });
  return { homework: hw, rows: enr.map((e) => ({ student: e.student, rollNo: e.rollNo, submission: subs.find((s) => s.studentId === e.studentId) ?? null })) };
}

export async function reviewSubmission(ctx: Ctx, submissionId: string, input: { feedback?: string; status: "REVIEWED" | "COMPLETED" }) {
  const s = await db.homeworkSubmission.findFirst({ where: { id: submissionId, homework: { schoolId: ctx.schoolId } }, include: { homework: true } });
  if (!s) throw notFound();
  const t = await teacherOf(ctx);
  if (s.homework.teacherId !== t?.id && !hasPermission(ctx, "academics.manage")) throw forbidden();
  return db.homeworkSubmission.update({ where: { id: submissionId }, data: { ...input, reviewedAt: new Date() } });
}
