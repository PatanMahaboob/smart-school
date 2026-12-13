import { z } from "zod";
import { route } from "@/server/http";
import { sectionTimetable, setTimetableSlot } from "@/server/services/academics";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const GET = route({ auth: ["academics.read", "academics.manage"] }, async ({ ctx, params }) => sectionTimetable(ctx, params.sectionId));

export const PUT = route(
  {
    auth: "academics.manage",
    body: z.object({ dayOfWeek: z.number().int().min(1).max(6), period: z.number().int().min(1).max(10), startTime: hhmm, endTime: hhmm, subjectId: z.string().nullable() }),
  },
  async ({ ctx, params, body }) => setTimetableSlot(ctx, { ...body, sectionId: params.sectionId }),
);
