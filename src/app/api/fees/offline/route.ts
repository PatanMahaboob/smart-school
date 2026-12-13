import { z } from "zod";
import { route, zDate } from "@/server/http";
import { recordOfflinePayment } from "@/server/services/fees";

export const POST = route(
  {
    auth: "payments.record",
    body: z.object({
      invoiceId: z.string(), amount: z.number().positive(), method: z.enum(["CASH", "CHEQUE", "BANK_TRANSFER", "UPI_OFFLINE"]),
      referenceNo: z.string().trim().max(60).optional(), paidAt: zDate.optional(),
    }),
  },
  async ({ ctx, body }) => recordOfflinePayment(ctx, body),
);
