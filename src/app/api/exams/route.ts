import { z } from "zod";
import { ExamType } from "@prisma/client";
import { route, zDate, hasPermission } from "@/server/http";
import { db } from "@/server/db";
import { createExam } from "@/server/services/exams";
import { teacherOf } from "@/server/access";

export const GET = route({ auth: ["exams.manage", "exams.approve", "marks.enter", "results.read"], query: z.object({ academicYearId: z.string().optional(), classId: z.string().optional() }) }, async ({ ctx, query }) => {
  let classIds: string[] | undefined;
  if (!hasPermission(ctx, ["exams.manage", "exams.approve"])) {
    const t = await teacherOf(ctx);
    const as = t ? await db.teacherAssignment.findMany({ where: { teacherId: t.id }, include: { section: true } }) : [];
    classIds = [...new Set(as.map((a) => a.section.classId))];
  }
  const exams = await db.examination.findMany({
    where: { schoolId: ctx.schoolId, academicYearId: query.academicYearId, classId: query.classId ?? (classIds ? { in: classIds } : undefined) },
    orderBy: [{ startDate: "desc" }],
    include: { _count: { select: { subjects: true, reportCards: true } } },
  });
  const classes = await db.class.findMany({ where: { id: { in: exams.map((e) => e.classId) } } });
  return exams.map((e) => ({ ...e, className: classes.find((c) => c.id === e.classId)?.name }));
});

export const POST = route(
  {
    auth: "exams.manage",
    body: z.object({
      academicYearId: z.string(), classId: z.string(), name: z.string().trim().min(2).max(60), type: z.nativeEnum(ExamType), startDate: zDate, endDate: zDate,
      subjects: z.array(z.object({ subjectId: z.string(), maxMarks: z.number().positive().max(1000), passMarks: z.number().min(0).max(1000), examDate: zDate.optional() })).min(1),
    }),
  },
  async ({ ctx, body }) => createExam(ctx, body),
);
