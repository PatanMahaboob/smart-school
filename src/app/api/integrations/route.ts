import { route } from "@/server/http";
import { describeIntegration } from "@/server/integrations";

export const GET = route({ auth: "integrations.manage", allowNoSchool: true }, async ({ ctx }) => ({
  school: ctx.schoolId ? await Promise.all((["razorpay", "whatsapp", "smtp"] as const).map((p) => describeIntegration(ctx.schoolId, p))) : [],
}));
