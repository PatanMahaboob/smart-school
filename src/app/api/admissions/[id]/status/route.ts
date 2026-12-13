import { z } from "zod";
import { AdmissionStatus } from "@prisma/client";
import { route } from "@/server/http";
import { changeAdmissionStatus } from "@/server/services/admissions";

export const POST = route(
  { auth: "admissions.manage", body: z.object({ status: z.nativeEnum(AdmissionStatus), note: z.string().trim().max(500).optional() }) },
  async ({ ctx, params, body }) => changeAdmissionStatus(ctx, params.id, body.status, body.note || undefined),
);
