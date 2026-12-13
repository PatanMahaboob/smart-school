import { z } from "zod";
import { route } from "@/server/http";
import { enrollAdmission } from "@/server/services/admissions";

export const POST = route({ auth: "admissions.manage", body: z.object({ sectionId: z.string().min(1) }) }, async ({ ctx, params, body }) =>
  enrollAdmission(ctx, params.id, body.sectionId),
);
