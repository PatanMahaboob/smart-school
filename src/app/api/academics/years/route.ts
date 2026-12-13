import { z } from "zod";
import { route, zDate } from "@/server/http";
import { createYear } from "@/server/services/academics";

export const POST = route(
  {
    auth: "academics.manage",
    body: z.object({ name: z.string().trim().regex(/^\d{4}-\d{2}$/, "Format: 2026-27"), startDate: zDate, endDate: zDate, isCurrent: z.boolean(), copyFromYearId: z.string().optional() }),
  },
  async ({ ctx, body }) => createYear(ctx, body),
);
