import { z } from "zod";
import { route } from "@/server/http";
import { reviewLeave } from "@/server/services/staff";

export const POST = route({ auth: "leave.approve", body: z.object({ status: z.enum(["APPROVED", "REJECTED"]), note: z.string().max(300).optional() }) }, async ({ ctx, params, body }) =>
  reviewLeave(ctx, params.id, body.status, body.note),
);
