import { z } from "zod";
import { route, zDate } from "@/server/http";
import { applyLeave, listLeave } from "@/server/services/staff";

export const GET = route({ auth: ["leave.apply", "leave.approve"], query: z.object({ status: z.string().optional(), mine: z.string().optional() }) }, async ({ ctx, query }) =>
  listLeave(ctx, { status: query.status || undefined, mine: query.mine === "1" }),
);
export const POST = route(
  { auth: "leave.apply", body: z.object({ leaveType: z.enum(["CASUAL", "SICK", "EARNED", "OTHER"]), fromDate: zDate, toDate: zDate, reason: z.string().trim().min(5).max(500) }) },
  async ({ ctx, body }) => applyLeave(ctx, body),
);
