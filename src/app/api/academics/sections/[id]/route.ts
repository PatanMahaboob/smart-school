import { z } from "zod";
import { route } from "@/server/http";
import { updateSection } from "@/server/services/academics";

export const PATCH = route(
  { auth: "academics.manage", body: z.object({ classTeacherId: z.string().nullable().optional(), capacity: z.number().int().min(1).max(100).optional() }) },
  async ({ ctx, params, body }) => updateSection(ctx, params.id, body),
);
