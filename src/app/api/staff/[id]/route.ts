import { z } from "zod";
import { route } from "@/server/http";
import { updateStaff } from "@/server/services/staff";
import { staffBody } from "@/server/bodies";

export const PATCH = route({ auth: "staff.write", body: staffBody.partial().extend({ isActive: z.boolean().optional() }) }, async ({ ctx, params, body }) =>
  updateStaff(ctx, params.id, body),
);
