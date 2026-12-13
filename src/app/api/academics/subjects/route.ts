import { z } from "zod";
import { route } from "@/server/http";
import { createSubject } from "@/server/services/academics";

export const POST = route(
  { auth: "academics.manage", body: z.object({ name: z.string().trim().min(2).max(60), code: z.string().trim().min(2).max(10).regex(/^[A-Za-z0-9]+$/) }) },
  async ({ ctx, body }) => createSubject(ctx, body),
);
