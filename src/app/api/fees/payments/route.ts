import { z } from "zod";
import { route, zPage, paging } from "@/server/http";
import { db } from "@/server/db";

export const GET = route({ auth: "fees.read", query: zPage.extend({ status: z.string().optional(), method: z.string().optional() }) }, async ({ ctx, query }) => {
  const where = {
    schoolId: ctx.schoolId,
    status: (query.status || undefined) as never,
    method: (query.method || undefined) as never,
    OR: query.q
      ? [
          { gatewayPaymentId: { contains: query.q } }, { gatewayOrderId: { contains: query.q } }, { referenceNo: { contains: query.q } },
          { invoice: { invoiceNo: { contains: query.q, mode: "insensitive" as const } } }, { receipt: { receiptNo: { contains: query.q, mode: "insensitive" as const } } },
        ]
      : undefined,
  };
  const [items, total] = await Promise.all([
    db.payment.findMany({
      where, orderBy: { createdAt: "desc" }, ...paging(query),
      include: { receipt: true, refunds: true, invoice: { select: { invoiceNo: true, student: { select: { firstName: true, lastName: true, admissionNo: true } } } } },
    }),
    db.payment.count({ where }),
  ]);
  return { items, total };
});
