import { z } from "zod";
import { route } from "@/server/http";
import { reviewSubmission } from "@/server/services/homework";

export const PATCH = route(
  { auth: "homework.manage", body: z.object({ feedback: z.string().max(1000).optional(), status: z.enum(["REVIEWED", "COMPLETED"]) }) },
  async ({ ctx, params, body }) => reviewSubmission(ctx, params.id, body),
);
