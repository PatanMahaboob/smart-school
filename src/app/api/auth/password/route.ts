import { z } from "zod";
import { route } from "@/server/http";
import { changePassword } from "@/server/services/auth";
import { audit } from "@/server/audit";

export const POST = route(
  { auth: "user", allowNoSchool: true, body: z.object({ current: z.string().min(1), next: z.string().min(1).max(200) }), rateLimit: { name: "pw", limit: 10, windowSec: 300, by: "user" } },
  async ({ ctx, body }) => {
    await changePassword(ctx.user.id, body.current, body.next);
    await audit(ctx, "auth.password_changed", "User", ctx.user.id);
    return { ok: true };
  },
);
