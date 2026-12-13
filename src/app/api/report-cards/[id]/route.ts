import { z } from "zod";
import { route } from "@/server/http";
import { updateRemarks } from "@/server/services/exams";

export const PATCH = route(
  { auth: ["exams.approve", "marks.enter"], body: z.object({ teacherRemarks: z.string().max(400).optional(), principalRemarks: z.string().max(400).optional() }) },
  async ({ ctx, params, body }) => updateRemarks(ctx, params.id, body),
);
