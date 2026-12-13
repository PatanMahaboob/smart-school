import { z } from "zod";
import { route } from "@/server/http";
import { sectionRoster } from "@/server/services/attendance";
import { dateOnly } from "@/server/school";

export const GET = route(
  { auth: ["attendance.mark", "attendance.manage"], query: z.object({ sectionId: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }) },
  async ({ ctx, query }) => sectionRoster(ctx, query.sectionId, dateOnly(query.date)),
);
