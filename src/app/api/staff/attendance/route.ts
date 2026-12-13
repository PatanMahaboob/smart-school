import { z } from "zod";
import { route } from "@/server/http";
import { markStaffAttendance, staffAttendanceDay } from "@/server/services/staff";
import { ATTENDANCE_STATUSES } from "@/lib/schemas";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const GET = route({ auth: "staff.write", query: z.object({ date }) }, async ({ ctx, query }) => staffAttendanceDay(ctx, query.date));
export const POST = route(
  { auth: "staff.write", body: z.object({ date, entries: z.array(z.object({ staffId: z.string(), status: z.enum(ATTENDANCE_STATUSES) })).min(1) }) },
  async ({ ctx, body }) => markStaffAttendance(ctx, body.date, body.entries),
);
