import { z } from "zod";
import { route } from "@/server/http";
import { submitAttendance } from "@/server/services/attendance";
import { ATTENDANCE_STATUSES } from "@/lib/schemas";

export const POST = route(
  {
    auth: ["attendance.mark", "attendance.manage"],
    body: z.object({
      sectionId: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      entries: z.array(z.object({ studentId: z.string(), status: z.enum(ATTENDANCE_STATUSES), remark: z.string().max(200).optional() })).min(1).max(200),
    }),
  },
  async ({ ctx, body }) => submitAttendance(ctx, body),
);
