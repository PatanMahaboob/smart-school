import { z } from "zod";
import { route } from "@/server/http";
import { saveIntegration, describeIntegration, type Provider } from "@/server/integrations";
import { badRequest } from "@/server/errors";
import { audit } from "@/server/audit";

export const PUT = route(
  { auth: "integrations.manage", body: z.object({ enabled: z.boolean(), values: z.record(z.string().max(500)) }) },
  async ({ ctx, params, body }) => {
    const p = params.provider as Provider;
    if (!["razorpay", "whatsapp", "smtp"].includes(p)) throw badRequest("Unknown provider");
    await saveIntegration(ctx.schoolId, p, body, ctx.user.id);
    // Secrets are never written to the audit log.
    await audit(ctx, "integration.update", "IntegrationSetting", p, { after: { enabled: body.enabled, fields: Object.keys(body.values).filter((k) => body.values[k]) } });
    return describeIntegration(ctx.schoolId, p);
  },
);
