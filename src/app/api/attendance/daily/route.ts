import { z } from "zod";
import { route } from "@/server/http";
import { dailySummary } from "@/server/services/attendance";
import { dateOnly } from "@/server/school";

export const GET = route({ auth: ["attendance.manage", "reports.read"], query: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }) }, async ({ ctx, query }) =>
  dailySummary(ctx, dateOnly(query.date)),
);
