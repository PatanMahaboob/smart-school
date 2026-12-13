import { z } from "zod";
import { route } from "@/server/http";
import { refundPayment } from "@/server/payments/razorpay";

export const POST = route({ auth: "payments.refund", body: z.object({ amount: z.number().positive(), reason: z.string().trim().min(3).max(200) }) }, async ({ ctx, params, body }) =>
  refundPayment(ctx, params.id, body.amount, body.reason),
);
