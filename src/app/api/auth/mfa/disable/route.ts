import { z } from "zod";
import { route } from "@/server/http";
import { disableMfa } from "@/server/services/auth";
import { audit } from "@/server/audit";

export const POST = route({ auth: "user", allowNoSchool: true, body: z.object({ password: z.string().min(1) }) }, async ({ ctx, body }) => {
  await disableMfa(ctx.user.id, body.password);
  await audit(ctx, "auth.mfa_disabled", "User", ctx.user.id);
  return { ok: true };
});
