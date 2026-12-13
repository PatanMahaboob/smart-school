import { z } from "zod";
import { FeeCategoryType } from "@prisma/client";
import { route } from "@/server/http";
import { db } from "@/server/db";

export const GET = route({ auth: ["fees.read", "fees.manage"] }, async ({ ctx }) => db.feeCategory.findMany({ where: { schoolId: ctx.schoolId }, orderBy: { name: "asc" } }));
export const POST = route(
  { auth: "fees.manage", body: z.object({ name: z.string().trim().min(2).max(60), type: z.nativeEnum(FeeCategoryType), description: z.string().max(200).optional() }) },
  async ({ ctx, body }) => db.feeCategory.create({ data: { ...body, schoolId: ctx.schoolId } }),
);
