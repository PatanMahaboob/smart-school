import { route, hasPermission } from "@/server/http";
import { getInvoice } from "@/server/services/fees";
import { assertCanViewStudent } from "@/server/access";

/** Staff with fees.read, or the student's own parent. */
export const GET = route({ auth: "user" }, async ({ ctx, params }) => {
  const inv = await getInvoice(ctx, params.id);
  if (!hasPermission(ctx, "fees.read")) await assertCanViewStudent(ctx, inv.studentId);
  return inv;
});
