import { z } from "zod";
import { route, zPage, paging } from "@/server/http";
import { db } from "@/server/db";

export const GET = route({ auth: "enquiries.manage", query: zPage.extend({ status: z.string().optional() }) }, async ({ ctx, query }) => {
  const where = {
    schoolId: ctx.schoolId,
    status: query.status || undefined,
    OR: query.q ? [{ name: { contains: query.q, mode: "insensitive" as const } }, { phone: { contains: query.q } }] : undefined,
  };
  const [items, total, counts] = await Promise.all([
    db.enquiry.findMany({ where, orderBy: { createdAt: "desc" }, ...paging(query) }),
    db.enquiry.count({ where }),
    db.enquiry.groupBy({ by: ["status"], where: { schoolId: ctx.schoolId }, _count: true }),
  ]);
  return { items, total, counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) };
});
