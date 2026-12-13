import { z } from "zod";
import { route } from "@/server/http";
import { requestPasswordReset } from "@/server/services/auth";

export const POST = route(
  { auth: "public", body: z.object({ identifier: z.string().trim().min(3).max(120) }), rateLimit: { name: "forgot", limit: 5, windowSec: 900 } },
  async ({ body }) => {
    await requestPasswordReset(body.identifier);
    return { ok: true, message: "If an account with an email address exists, a reset link has been sent. Otherwise, contact the school office." };
  },
);
