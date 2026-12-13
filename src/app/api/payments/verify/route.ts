import { z } from "zod";
import { route } from "@/server/http";
import { verifyCheckout } from "@/server/payments/razorpay";

export const POST = route(
  { auth: ["portal.parent", "fees.read"], body: z.object({ orderId: z.string().max(60), paymentId: z.string().max(60), signature: z.string().max(200) }) },
  async ({ ctx, body }) => verifyCheckout(ctx, body),
);
