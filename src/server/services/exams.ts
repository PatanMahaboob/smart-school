import { ExamType, Prisma } from "@prisma/client";
import { db } from "../db";
import { badRequest, forbidden, notFound } from "../errors";
import { assertCanViewStudent, guardianRecipients, teacherOf } from "../access";
import { notify } from "../notifications/engine";
import { audit } from "../audit";
import { hasPermission, type Ctx } from "../http";
import { env } from "../env";
import { studentSummary } from "./attendance";

export type GradeBand = { min: number; grade: string; remark?: string };
export const DEFAULT_SCALE: GradeBand[] = [
  { min: 91, grade: "A1", remark: "Outstanding" },
  { min: 81, grade: "A2", remark: "Excellent" },
  { min: 71, grade: "B1", remark: "Very good" },
  { min: 61, grade: "B2", remark: "Good" },
  { min: 51, grade: "C1", remark: "Above average" },
  { min: 41, grade: "C2", remark: "Average" },
  { min: 33, grade: "D", remark: "Pass" },
  { min: 0, grade: "E", remark: "Needs improvement" },
];

export function gradeFor(pct: number, scale: GradeBand[] = DEFAULT_SCALE) {
  const s = [...scale].sort((a, b) => b.min - a.min);
  return s.find((b) => pct >= b.min) ?? s[s.length - 1];
}

export async function createExam(
  ctx: Ctx,
  input: {
    academicYearId: string; classId: string; name: string; type: ExamType; startDate: Date; endDate: Date;
    subjects: { subjectId: string; maxMarks: number; passMarks: number; examDate?: Date }[];
  },
) {
  if (input.endDate < input.startDate) throw badRequest("End date must be after start date");
  const cls = await db.class.findFirst({ where: { id: input.classId, schoolId: ctx.schoolId, academicYearId: input.academicYearId } });
  if (!cls) throw badRequest("Invalid class");
  for (const s of input.subjects) if (s.passMarks > s.maxMarks) throw badRequest("Pass marks cannot exceed maximum marks");
  const exam = await db.examination.create({
    data: {
      schoolId: ctx.schoolId, academicYearId: input.academicYearId, classId: input.classId, name: input.name, type: input.type,
      startDate: input.startDate, endDate: input.endDate, status: "MARKS_ENTRY",
      subjects: { create: input.subjects.map((s) => ({ subjectId: s.subjectId, maxMarks: s.maxMarks, passMarks: s.passMarks, examDate: s.examDate })) },
    },
  });
  await audit(ctx, "exam.create", "Examination", exam.id, { after: input });
  return exam;
}

async function examFor(ctx: Ctx, id: string) {
  const e = await db.examination.findFirst({ where: { id, schoolId: ctx.schoolId }, include: { subjects: true } });
  if (!e) throw notFound("Examination not found");
  return e;
}

async function assertCanEnterMarks(ctx: Ctx, sectionId: string, subjectId: string) {
  if (hasPermission(ctx, ["exams.manage", "exams.approve"])) return;
  const t = await teacherOf(ctx);
  const ok = t && (await db.teacherAssignment.findFirst({ where: { teacherId: t.id, sectionId, subjectId } }));
  if (!ok) throw forbidden("You are not assigned to teach this subject in this section");
}

export async function marksSheet(ctx: Ctx, examSubjectId: string, sectionId: string) {
  const es = await db.examSubject.findFirst({ where: { id: examSubjectId, examination: { schoolId: ctx.schoolId } }, include: { examination: true } });
  if (!es) throw notFound();
  const section = await db.section.findFirst({ where: { id: sectionId, classId: es.examination.classId } });
  if (!section) throw badRequest("Section is not part of this examination's class");
  await assertCanEnterMarks(ctx, sectionId, es.subjectId);
  const enr = await db.studentEnrollment.findMany({
    where: { sectionId, academicYearId: es.examination.academicYearId, student: { deletedAt: null, status: "ACTIVE" } },
    include: { student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } } },
    orderBy: { rollNo: "asc" },
  });
  const marks = await db.mark.findMany({ where: { examSubjectId, studentId: { in: enr.map((e) => e.studentId) } } });
  const m = new Map(marks.map((x) => [x.studentId, x]));
  const subject = await db.subject.findUnique({ where: { id: es.subjectId } });
  return {
    exam: { id: es.examination.id, name: es.examination.name, status: es.examination.status },
    subject: subject?.name, maxMarks: es.maxMarks, passMarks: es.passMarks,
    locked: es.examination.status !== "MARKS_ENTRY" && es.examination.status !== "PENDING_APPROVAL",
    students: enr.map((e) => {
      const mk = m.get(e.studentId);
      return { ...e.student, rollNo: e.rollNo, marksObtained: mk?.marksObtained ?? null, isAbsent: mk?.isAbsent ?? false, status: mk?.status ?? null, remark: mk?.remark ?? null };
    }),
  };
}

export async function saveMarks(
  ctx: Ctx,
  input: { examSubjectId: string; sectionId: string; submit: boolean; entries: { studentId: string; marksObtained: number | null; isAbsent: boolean; remark?: string }[] },
) {
  const sheet = await marksSheet(ctx, input.examSubjectId, input.sectionId);
  if (sheet.locked) throw badRequest("Marks are locked: results have been approved");
  const isAdmin = hasPermission(ctx, "exams.approve");
  const max = Number(sheet.maxMarks);
  const enrolled = new Map(sheet.students.map((s) => [s.id, s]));
  for (const e of input.entries) {
    const st = enrolled.get(e.studentId);
    if (!st) throw badRequest("Student not in this section");
    if (st.status === "SUBMITTED" && !isAdmin) throw forbidden("Marks already submitted for approval; ask an administrator to make changes");
    if (!e.isAbsent && (e.marksObtained === null || e.marksObtained < 0 || e.marksObtained > max)) {
      if (input.submit || e.marksObtained !== null) throw badRequest(`Marks for ${st.firstName} must be between 0 and ${max}`);
    }
  }
  if (input.submit && input.entries.length !== sheet.students.length) throw badRequest("Enter marks (or mark absent) for every student before submitting");

  await db.$transaction(
    input.entries.map((e) =>
      db.mark.upsert({
        where: { examSubjectId_studentId: { examSubjectId: input.examSubjectId, studentId: e.studentId } },
        update: { marksObtained: e.isAbsent ? null : e.marksObtained, isAbsent: e.isAbsent, remark: e.remark, status: input.submit ? "SUBMITTED" : "DRAFT", enteredById: ctx.user.id },
        create: {
          schoolId: ctx.schoolId, examSubjectId: input.examSubjectId, studentId: e.studentId, marksObtained: e.isAbsent ? null : e.marksObtained,
          isAbsent: e.isAbsent, remark: e.remark, status: input.submit ? "SUBMITTED" : "DRAFT", enteredById: ctx.user.id,
        },
      }),
    ),
  );
  if (input.submit) {
    await audit(ctx, "marks.submit", "ExamSubject", input.examSubjectId, { after: { sectionId: input.sectionId, count: input.entries.length } });
    await refreshExamStatus(sheet.exam.id);
  }
  return { saved: input.entries.length, submitted: input.submit };
}

/** Moves the exam to PENDING_APPROVAL once every student has submitted marks in every subject. */
async function refreshExamStatus(examId: string) {
  const p = await examProgressRaw(examId);
  const done = p.every((x) => x.submitted === x.expected && x.expected > 0);
  const e = await db.examination.findUniqueOrThrow({ where: { id: examId } });
  if (done && e.status === "MARKS_ENTRY") await db.examination.update({ where: { id: examId }, data: { status: "PENDING_APPROVAL" } });
}

async function examProgressRaw(examId: string) {
  const exam = await db.examination.findUniqueOrThrow({ where: { id: examId }, include: { subjects: true } });
  const sections = await db.section.findMany({ where: { classId: exam.classId, deletedAt: null } });
  const subjects = await db.subject.findMany({ where: { id: { in: exam.subjects.map((s) => s.subjectId) } } });
  const sn = new Map(subjects.map((s) => [s.id, s.name]));
  const out = [];
  for (const es of exam.subjects) {
    for (const sec of sections) {
      const expected = await db.studentEnrollment.count({ where: { sectionId: sec.id, academicYearId: exam.academicYearId, student: { status: "ACTIVE", deletedAt: null } } });
      const submitted = await db.mark.count({
        where: { examSubjectId: es.id, status: { in: ["SUBMITTED", "APPROVED"] }, student: { enrollments: { some: { sectionId: sec.id, academicYearId: exam.academicYearId } } } },
      });
      out.push({ examSubjectId: es.id, subjectId: es.subjectId, subject: sn.get(es.subjectId), sectionId: sec.id, section: sec.name, expected, submitted });
    }
  }
  return out;
}

export async function examDetail(ctx: Ctx, id: string) {
  const exam = await examFor(ctx, id);
  const cls = await db.class.findUnique({ where: { id: exam.classId } });
  return { ...exam, className: cls?.name, progress: await examProgressRaw(id) };
}

/**
 * Approves results: validates completeness, computes totals/percentages/grades/pass-fail/ranks and
 * attendance summaries, and writes one ReportCard per student. Results remain hidden until published.
 */
export async function approveExam(ctx: Ctx, id: string) {
  const exam = await examFor(ctx, id);
  if (!["PENDING_APPROVAL", "MARKS_ENTRY", "APPROVED"].includes(exam.status)) throw badRequest("Exam is not awaiting approval");
  const progress = await examProgressRaw(id);
  const incomplete = progress.filter((p) => p.submitted < p.expected);
  if (incomplete.length) {
    throw badRequest(`Marks not submitted: ${incomplete.map((p) => `${p.subject} (Section ${p.section})`).join(", ")}`);
  }
  const settings = await db.schoolSettings.findUnique({ where: { schoolId: ctx.schoolId } });
  const scale = (settings?.gradingScale as GradeBand[] | null) ?? DEFAULT_SCALE;
  const passPct = Number(settings?.passPercentage ?? 33);
  const year = await db.academicYear.findUniqueOrThrow({ where: { id: exam.academicYearId } });

  const enr = await db.studentEnrollment.findMany({
    where: { academicYearId: exam.academicYearId, section: { classId: exam.classId }, student: { status: "ACTIVE", deletedAt: null } },
  });
  const marks = await db.mark.findMany({ where: { examSubjectId: { in: exam.subjects.map((s) => s.id) } } });

  type Card = {
    studentId: string; sectionId: string; totalObtained: number; totalMax: number; percentage: number;
    grade: string; result: string; attendancePresent: number; attendanceTotal: number; rank: number;
  };
  const cards: Card[] = [];
  for (const e of enr) {
    let obtained = 0, max = 0, failedSubject = false;
    for (const es of exam.subjects) {
      const mk = marks.find((m) => m.studentId === e.studentId && m.examSubjectId === es.id);
      const got = mk?.isAbsent ? 0 : Number(mk?.marksObtained ?? 0);
      obtained += got;
      max += Number(es.maxMarks);
      if (got < Number(es.passMarks)) failedSubject = true;
    }
    const percentage = max ? Math.round((obtained / max) * 10000) / 100 : 0;
    const att = await studentSummary(e.studentId, year.startDate, exam.endDate);
    cards.push({
      studentId: e.studentId, sectionId: e.sectionId, totalObtained: obtained, totalMax: max, percentage,
      grade: gradeFor(percentage, scale).grade, result: !failedSubject && percentage >= passPct ? "PASS" : "FAIL",
      attendancePresent: att.attended, attendanceTotal: att.total, rank: 0,
    });
  }
  // Competition ranking ("1224") by percentage across the class.
  const sorted = [...cards].sort((a, b) => b.percentage - a.percentage);
  for (const c of cards) c.rank = sorted.findIndex((s) => s.percentage === c.percentage) + 1;

  await db.$transaction(async (tx) => {
    for (const c of cards) {
      await tx.reportCard.upsert({
        where: { examinationId_studentId: { examinationId: id, studentId: c.studentId } },
        update: { ...c, generatedAt: new Date() },
        create: { ...c, schoolId: ctx.schoolId, examinationId: id },
      });
    }
    await tx.mark.updateMany({ where: { examSubjectId: { in: exam.subjects.map((s) => s.id) } }, data: { status: "APPROVED" } });
    await tx.examination.update({ where: { id }, data: { status: "APPROVED", approvedById: ctx.user.id, approvedAt: new Date() } });
    await audit(ctx, "exam.approve", "Examination", id, { after: { reportCards: cards.length } }, tx);
  });
  return { reportCards: cards.length };
}

/** Sends results back to marks entry (e.g. a correction is needed). Only before publication. */
export async function reopenExam(ctx: Ctx, id: string) {
  const exam = await examFor(ctx, id);
  if (exam.status === "PUBLISHED") throw badRequest("Published results cannot be reopened");
  await db.mark.updateMany({ where: { examSubjectId: { in: exam.subjects.map((s) => s.id) } }, data: { status: "DRAFT" } });
  await db.examination.update({ where: { id }, data: { status: "MARKS_ENTRY", approvedAt: null, approvedById: null } });
  await audit(ctx, "exam.reopen", "Examination", id);
}

export async function publishExam(ctx: Ctx, id: string) {
  const exam = await examFor(ctx, id);
  if (exam.status !== "APPROVED") throw badRequest("Results must be approved before publishing");
  await db.examination.update({ where: { id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
  await audit(ctx, "exam.publish", "Examination", id);
  const cards = await db.reportCard.findMany({ where: { examinationId: id } });
  const gs = await guardianRecipients(cards.map((c) => c.studentId));
  for (const c of cards) {
    const mine = gs.filter((g) => g.studentId === c.studentId);
    if (!mine.length) continue;
    await notify({
      schoolId: ctx.schoolId,
      eventType: "RESULT_PUBLISHED",
      recipients: mine.map((g) => g.recipient),
      variables: {
        parentName: mine[0].recipient.name, examName: exam.name, studentName: `${mine[0].student.firstName} ${mine[0].student.lastName}`,
        percentage: Number(c.percentage).toFixed(2), grade: c.grade, result: c.result, url: `${env().APP_URL}/portal/results`,
      },
      relatedType: "ReportCard",
      relatedId: c.id,
      dedupeKey: `result:${c.id}`,
    });
  }
  return { notified: cards.length };
}

export async function updateRemarks(ctx: Ctx, reportCardId: string, data: { teacherRemarks?: string; principalRemarks?: string }) {
  const rc = await db.reportCard.findFirst({ where: { id: reportCardId, schoolId: ctx.schoolId }, include: { examination: true } });
  if (!rc) throw notFound();
  if (rc.examination.status === "PUBLISHED" && !hasPermission(ctx, "exams.approve")) throw forbidden("Results are published");
  if (data.principalRemarks !== undefined && !hasPermission(ctx, "exams.approve")) throw forbidden("Only administrators can add principal remarks");
  if (!hasPermission(ctx, "exams.approve")) {
    const t = await teacherOf(ctx);
    const sec = await db.section.findUnique({ where: { id: rc.sectionId } });
    if (!t || sec?.classTeacherId !== t.id) throw forbidden("Only the class teacher can add remarks");
  }
  return db.reportCard.update({ where: { id: reportCardId }, data });
}

/** Full report card data. Parents/students only see PUBLISHED exams of their own child. */
export async function reportCardData(ctx: Ctx, examinationId: string, studentId: string) {
  const student = await assertCanViewStudent(ctx, studentId);
  const rc = await db.reportCard.findUnique({ where: { examinationId_studentId: { examinationId, studentId } }, include: { examination: { include: { subjects: true } } } });
  if (!rc || rc.schoolId !== ctx.schoolId) throw notFound("Report card not available");
  const staffView = hasPermission(ctx, ["results.read", "exams.approve", "exams.manage"]);
  if (rc.examination.status !== "PUBLISHED" && !staffView) throw notFound("Report card not available");
  const [marks, subjects, section, year, school] = await Promise.all([
    db.mark.findMany({ where: { studentId, examSubjectId: { in: rc.examination.subjects.map((s) => s.id) } } }),
    db.subject.findMany({ where: { id: { in: rc.examination.subjects.map((s) => s.subjectId) } } }),
    db.section.findUnique({ where: { id: rc.sectionId }, include: { class: true } }),
    db.academicYear.findUnique({ where: { id: rc.examination.academicYearId } }),
    db.school.findUniqueOrThrow({ where: { id: ctx.schoolId }, include: { settings: true } }),
  ]);
  const enr = await db.studentEnrollment.findFirst({ where: { studentId, academicYearId: rc.examination.academicYearId } });
  const scale = (school.settings?.gradingScale as GradeBand[] | null) ?? DEFAULT_SCALE;
  return {
    school, student, section, year, rollNo: enr?.rollNo ?? null, reportCard: rc,
    subjects: rc.examination.subjects.map((es) => {
      const m = marks.find((x) => x.examSubjectId === es.id);
      const got = m?.isAbsent ? 0 : Number(m?.marksObtained ?? 0);
      const pct = (got / Number(es.maxMarks)) * 100;
      return {
        name: subjects.find((s) => s.id === es.subjectId)?.name ?? "", maxMarks: Number(es.maxMarks), passMarks: Number(es.passMarks),
        obtained: m?.isAbsent ? null : got, absent: !!m?.isAbsent, grade: gradeFor(pct, scale).grade, passed: got >= Number(es.passMarks),
      };
    }),
  };
}

export async function studentResults(ctx: Ctx, studentId: string) {
  await assertCanViewStudent(ctx, studentId);
  const where: Prisma.ReportCardWhereInput = { studentId, schoolId: ctx.schoolId };
  if (!hasPermission(ctx, ["results.read", "exams.approve"])) where.examination = { status: "PUBLISHED" };
  return db.reportCard.findMany({ where, include: { examination: { select: { id: true, name: true, type: true, endDate: true, status: true } } }, orderBy: { generatedAt: "desc" } });
}
