import { z } from "zod";
import { route } from "@/server/http";
import { setDocumentStatus } from "@/server/services/admissions";

export const POST = route(
  { auth: "admissions.manage", body: z.object({ status: z.enum(["VERIFIED", "REJECTED"]), note: z.string().max(300).optional() }) },
  async ({ ctx, params, body }) => setDocumentStatus(ctx, params.id, params.docId, body.status, body.note),
);
