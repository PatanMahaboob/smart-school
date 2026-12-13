import { z } from "zod";
import { route } from "@/server/http";
import { submitAdmission } from "@/server/services/admissions";
import { resolvePublicSchool } from "@/server/school";
import { ADMISSION_DOC_TYPES } from "@/lib/schemas";

const body = z.object({
  application: z.record(z.unknown()),
  documents: z.array(z.object({ type: z.enum(Object.keys(ADMISSION_DOC_TYPES) as [keyof typeof ADMISSION_DOC_TYPES]), fileId: z.string().min(1).max(40) })).max(10),
});

export const POST = route({ auth: "public", body, rateLimit: { name: "admission", limit: 5, windowSec: 3600 } }, async ({ req, body, ctx }) => {
  const school = await resolvePublicSchool(req.headers.get("host"));
  const a = await submitAdmission(school.id, body.application, body.documents, ctx.ip);
  return { applicationNo: a.applicationNo, status: a.status };
});
