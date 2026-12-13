import { z } from "zod";
import { route } from "@/server/http";
import { reportCardPdf } from "@/server/pdf/documents";
import { fileResponse } from "@/server/export";

/** Authorization (parent of the child / the student / staff) and publication checks live in reportCardData. */
export const GET = route({ auth: "user", query: z.object({ examId: z.string(), studentId: z.string() }) }, async ({ ctx, query }) => {
  const r = await reportCardPdf(ctx, query.examId, query.studentId);
  return fileResponse(r.buffer, r.filename, "application/pdf", true);
});
