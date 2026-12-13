import { z } from "zod";
import { route } from "@/server/http";
import { updateClassSubjects } from "@/server/services/academics";

export const PUT = route({ auth: "academics.manage", body: z.object({ subjectIds: z.array(z.string()) }) }, async ({ ctx, params, body }) =>
  updateClassSubjects(ctx, params.id, body.subjectIds),
);
