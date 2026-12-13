import { route } from "@/server/http";
import { gatewayStatus } from "@/server/payments/razorpay";

export const GET = route({ auth: "user" }, async ({ ctx }) => gatewayStatus(ctx.schoolId));
