import { z } from "zod";
import { route } from "@/server/http";
import { verifyMfa } from "@/server/services/auth";
import { SESSION_COOKIE } from "@/server/auth/session";
import { unauthorized } from "@/server/errors";

export const POST = route(
  { auth: "public", body: z.object({ code: z.string().regex(/^\d{6}$/) }), rateLimit: { name: "mfa", limit: 10, windowSec: 300 } },
  async ({ req, body }) => {
    const t = req.cookies.get(SESSION_COOKIE)?.value;
    if (!t) throw unauthorized();
    return verifyMfa(t, body.code);
  },
);
