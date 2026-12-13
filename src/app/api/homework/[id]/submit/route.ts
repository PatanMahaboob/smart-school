import { z } from "zod";
import { route } from "@/server/http";
import { submitHomework } from "@/server/services/homework";

export const POST = route(
  { auth: "portal.student", body: z.object({ text: z.string().max(5000).optional(), attachmentIds: z.array(z.string()).max(5).default([]) }) },
  async ({ ctx, params, body }) => submitHomework(ctx, params.id, body),
);
