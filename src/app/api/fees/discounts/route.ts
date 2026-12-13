import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { badRequest } from "@/server/errors";
import { audit } from "@/server/audit";

export const GET = route({ auth: ["fees.read", "fees.manage"], query: z.object({ studentId: z.string().optional() }) }, async ({ ctx, query }) =>
  db.studentDiscount.findMany({
    where: { schoolId: ctx.schoolId, studentId: query.studentId },
    include: { student: { select: { firstName: true, lastName: true, admissionNo: true } } },
    orderBy: { createdAt: "desc" },
  }),
);

export const POST = route(
  {
    auth: "fees.manage",
    body: z.object({
      studentId: z.string(), academicYearId: z.string(), categoryId: z.string().nullable(), kind: z.enum(["SCHOLARSHIP", "DISCOUNT", "CONCESSION"]),
      percent: z.number().min(0).max(100).nullable(), amount: z.number().min(0).nullable(), reason: z.string().trim().min(3).max(200),
    }),
  },
  async ({ ctx, body }) => {
    if (!body.percent === !body.amount) throw badRequest("Provide either a percentage or a flat amount");
    if (body.amount && !body.categoryId) throw badRequest("Flat-amount discounts must target a fee category");
    const s = await db.student.findFirst({ where: { id: body.studentId, schoolId: ctx.schoolId } });
    if (!s) throw badRequest("Invalid student");
    const d = await db.studentDiscount.create({ data: { ...body, schoolId: ctx.schoolId, approvedById: ctx.user.id } });
    await audit(ctx, "fee.discount", "StudentDiscount", d.id, { after: body });
    return d;
  },
);
