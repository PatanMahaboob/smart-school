import { route } from "@/server/http";
import { db } from "@/server/db";
import { notFound, badRequest } from "@/server/errors";
import { notify } from "@/server/notifications/engine";
import { guardianRecipients } from "@/server/access";
import { balanceOf } from "@/server/services/fees";
import { money } from "@/server/school";
import { env } from "@/server/env";

/** Manual reminder from the accounts desk (still never sent for a paid invoice). */
export const POST = route({ auth: "fees.manage", rateLimit: { name: "remind", limit: 30, windowSec: 600, by: "user" } }, async ({ ctx, params }) => {
  const inv = await db.studentInvoice.findFirst({ where: { id: params.id, schoolId: ctx.schoolId }, include: { student: true } });
  if (!inv) throw notFound();
  if (balanceOf(inv).lte(0) || inv.status === "CANCELLED" || inv.status === "PAID") throw badRequest("Invoice has no outstanding balance");
  const gs = await guardianRecipients([inv.studentId]);
  const ids = await notify({
    schoolId: ctx.schoolId, eventType: "FEE_REMINDER", recipients: gs.map((g) => g.recipient),
    variables: {
      parentName: gs[0]?.recipient.name ?? "Parent", balance: money(balanceOf(inv)), studentName: `${inv.student.firstName} ${inv.student.lastName}`,
      invoiceNo: inv.invoiceNo, when: inv.dueDate < new Date() ? "overdue" : "due soon", payUrl: `${env().APP_URL}/portal/fees?invoice=${inv.id}`,
    },
    relatedType: "StudentInvoice", relatedId: inv.id, dedupeKey: `fee-reminder:${inv.id}:manual:${Date.now()}`,
  });
  return { queued: ids.length };
});
