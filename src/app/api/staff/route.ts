import { z } from "zod";
import { StaffType } from "@prisma/client";
import { route } from "@/server/http";
import { listStaff, createStaff } from "@/server/services/staff";
import { staffBody } from "@/server/bodies";


export const GET = route({ auth: ["staff.read", "staff.write"], query: z.object({ q: z.string().optional(), type: z.nativeEnum(StaffType).optional() }) }, async ({ ctx, query }) =>
  listStaff(ctx, query),
);
export const POST = route({ auth: "staff.write", body: staffBody }, async ({ ctx, body }) => createStaff(ctx, body));
