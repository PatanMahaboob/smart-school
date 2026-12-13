import { z } from "zod";
import { route } from "@/server/http";
import { addSection } from "@/server/services/academics";

export const POST = route(
  { auth: "academics.manage", body: z.object({ name: z.string().trim().min(1).max(5), capacity: z.number().int().min(1).max(100).default(40) }) },
  async ({ ctx, params, body }) => addSection(ctx, params.id, body.name, body.capacity),
);
