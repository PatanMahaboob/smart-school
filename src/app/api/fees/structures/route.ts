import { z } from "zod";
import { route } from "@/server/http";
import { structureBody } from "@/server/bodies";
import { db } from "@/server/db";
import { upsertStructure } from "@/server/services/fees";


export const GET = route({ auth: ["fees.read", "fees.manage"], query: z.object({ academicYearId: z.string().optional() }) }, async ({ ctx, query }) => {
  const rows = await db.feeStructure.findMany({
    where: { schoolId: ctx.schoolId, deletedAt: null, academicYearId: query.academicYearId },
    include: { items: { include: { category: true } }, class: true, _count: { select: { invoices: true } } },
    orderBy: [{ class: { numericLevel: "asc" } }, { dueDate: "asc" }],
  });
  return rows.map((r) => ({ ...r, total: r.items.reduce((s, i) => s + Number(i.amount), 0) }));
});
export const POST = route({ auth: "fees.manage", body: structureBody }, async ({ ctx, body }) => upsertStructure(ctx, body));
