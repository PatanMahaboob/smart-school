import { route } from "@/server/http";
import { admissionFormPdf } from "@/server/pdf/documents";
import { fileResponse } from "@/server/export";

export const GET = route({ auth: "admissions.read" }, async ({ ctx, params }) => {
  const r = await admissionFormPdf(params.id, ctx.schoolId);
  return fileResponse(r.buffer, r.filename, "application/pdf", true);
});
