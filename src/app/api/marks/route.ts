import { z } from "zod";
import { route } from "@/server/http";
import { marksSheet, saveMarks } from "@/server/services/exams";

export const GET = route({ auth: ["marks.enter", "exams.manage", "exams.approve"], query: z.object({ examSubjectId: z.string(), sectionId: z.string() }) }, async ({ ctx, query }) =>
  marksSheet(ctx, query.examSubjectId, query.sectionId),
);

export const POST = route(
  {
    auth: ["marks.enter", "exams.manage", "exams.approve"],
    body: z.object({
      examSubjectId: z.string(), sectionId: z.string(), submit: z.boolean(),
      entries: z.array(z.object({ studentId: z.string(), marksObtained: z.number().nullable(), isAbsent: z.boolean(), remark: z.string().max(200).optional() })).max(200),
    }),
  },
  async ({ ctx, body }) => saveMarks(ctx, body),
);
