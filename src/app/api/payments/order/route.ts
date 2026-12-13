import { z } from "zod";
import { route } from "@/server/http";
import { createOrder } from "@/server/payments/razorpay";

export const POST = route(
  { auth: ["portal.parent", "fees.read"], body: z.object({ invoiceId: z.string(), amount: z.number().positive().optional() }), rateLimit: { name: "order", limit: 20, windowSec: 600, by: "user" } },
  async ({ ctx, body }) => createOrder(ctx, body.invoiceId, body.amount),
);
