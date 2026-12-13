import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { loginSchema } from "@/lib/schemas";
import { login, sessionCookie } from "@/server/services/auth";

export const POST = route(
  { auth: "public", body: loginSchema, rateLimit: { name: "login", limit: 10, windowSec: 300 } },
  async ({ req, body, ctx }) => {
    const r = await login(body.identifier, body.password, { ip: ctx.ip, userAgent: req.headers.get("user-agent") ?? undefined });
    return sessionCookie(NextResponse.json({ mfaRequired: r.mfaRequired, home: r.home, mustChangePassword: r.mustChangePassword }), r.token, r.maxAge);
  },
);
