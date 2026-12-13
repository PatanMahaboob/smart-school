import { z } from "zod";
import { route } from "@/server/http";
import { enableMfa } from "@/server/services/auth";
import { audit } from "@/server/audit";

export const POST = route({ auth: "user", allowNoSchool: true, body: z.object({ code: z.string().regex(/^\d{6}$/) }) }, async ({ ctx, body }) => {
  await enableMfa(ctx.user.id, body.code);
  await audit(ctx, "auth.mfa_enabled", "User", ctx.user.id);
  return { ok: true };
});
