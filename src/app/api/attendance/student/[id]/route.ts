import { z } from "zod";
import { route } from "@/server/http";
import { assertCanViewStudent } from "@/server/access";
import { studentHistory, studentSummary } from "@/server/services/attendance";
import { dateOnly, currentAcademicYear } from "@/server/school";

export const GET = route({ auth: "user", query: z.object({ from: z.string().optional(), to: z.string().optional() }) }, async ({ ctx, params, query }) => {
  await assertCanViewStudent(ctx, params.id);
  const year = await currentAcademicYear(ctx.schoolId);
  const from = query.from ? dateOnly(query.from) : year.startDate;
  const to = query.to ? dateOnly(query.to) : dateOnly(new Date());
  return { summary: await studentSummary(params.id, from, to), history: await studentHistory(params.id, from, to) };
});
