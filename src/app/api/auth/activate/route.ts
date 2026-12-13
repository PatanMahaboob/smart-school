import { z } from "zod";
import { route } from "@/server/http";
import { activate, tokenInfo } from "@/server/services/auth";
import { notFound } from "@/server/errors";

export const GET = route({ auth: "public", query: z.object({ token: z.string().min(10).max(100) }), rateLimit: { name: "activate", limit: 30, windowSec: 300 } }, async ({ query }) => {
  const info = await tokenInfo(query.token);
  if (!info) throw notFound("This link is invalid or has expired");
  return info;
});

export const POST = route(
  { auth: "public", body: z.object({ token: z.string().min(10).max(100), password: z.string().min(1).max(200) }), rateLimit: { name: "activate", limit: 10, windowSec: 300 } },
  async ({ body }) => activate(body.token, body.password),
);
