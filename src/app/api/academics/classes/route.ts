import { z } from "zod";
import { route } from "@/server/http";
import { createClass } from "@/server/services/academics";

export const POST = route(
  {
    auth: "academics.manage",
    body: z.object({
      academicYearId: z.string(), name: z.string().trim().min(1).max(40), numericLevel: z.number().int().min(-3).max(14),
      sections: z.array(z.string().max(5)).min(1), subjectIds: z.array(z.string()), branchId: z.string().optional(),
    }),
  },
  async ({ ctx, body }) => createClass(ctx, body),
);
