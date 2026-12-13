import { route, hasPermission } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { assertCanViewStudent } from "@/server/access";
import { receiptPdf } from "@/server/pdf/documents";
import { fileResponse } from "@/server/export";

/** Receipt PDF: fee staff, or the parent/student the invoice belongs to. */
export const GET = route({ auth: "user" }, async ({ ctx, params }) => {
  const p = await db.payment.findFirst({ where: { id: params.id, schoolId: ctx.schoolId }, include: { invoice: true } });
  if (!p) throw notFound("Receipt not found");
  if (!hasPermission(ctx, "fees.read")) await assertCanViewStudent(ctx, p.invoice.studentId);
  const r = await receiptPdf(p.id);
  return fileResponse(r.buffer, r.filename, "application/pdf", true);
});
