import { NextRequest, NextResponse } from "next/server";
import { maybeOpportunisticTick } from "./queue";
import { z, ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { AppError, forbidden, unauthorized } from "./errors";
import { resolveSession, SESSION_COOKIE, type AuthContext } from "./auth/session";
import { logger } from "./logger";
import { rateLimit } from "./ratelimit";
import { env } from "./env";
import type { PermissionKey } from "@/lib/permissions";

export interface Ctx extends AuthContext {
  schoolId: string; // guaranteed for tenant routes
  ip: string;
}

type RouteParams = { params: Promise<Record<string, string>> };

interface Options<B extends z.ZodTypeAny, Q extends z.ZodTypeAny> {
  /** "public": no session needed. "user": any signed-in user. Otherwise a permission list (any-of). */
  auth: "public" | "user" | PermissionKey | PermissionKey[];
  body?: B;
  query?: Q;
  rateLimit?: { name: string; limit: number; windowSec: number; by?: "ip" | "user" };
  /** Super-admin routes may run without an active school. */
  allowNoSchool?: boolean;
  /** Skip the Origin check (only for signed server-to-server webhooks). */
  skipCsrf?: boolean;
}

interface HandlerArgs<B, Q> {
  req: NextRequest;
  ctx: Ctx;
  body: B;
  query: Q;
  params: Record<string, string>;
}

export function clientIp(req: NextRequest) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

function checkOrigin(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin") ?? req.headers.get("referer");
  if (!origin) {
    // Browsers always send Origin on cross-site POSTs; non-browser clients without cookies are unaffected.
    if (req.cookies.get(SESSION_COOKIE)) throw new AppError(403, "CSRF", "Missing Origin header");
    return;
  }
  const allowed = new Set([new URL(env().APP_URL).host, req.headers.get("host") ?? ""]);
  let host = "";
  try {
    host = new URL(origin).host;
  } catch {
    /* invalid */
  }
  if (!allowed.has(host)) throw new AppError(403, "CSRF", "Cross-site request rejected");
}

export function errorResponse(e: unknown) {
  if (e instanceof AppError) {
    return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Please correct the highlighted fields", details: e.flatten() } },
      { status: 422 },
    );
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") {
      return NextResponse.json({ error: { code: "CONFLICT", message: "A record with these details already exists", details: e.meta } }, { status: 409 });
    }
    if (e.code === "P2025") return NextResponse.json({ error: { code: "NOT_FOUND", message: "Record not found" } }, { status: 404 });
  }
  logger.error("unhandled api error", { error: e instanceof Error ? e.stack : String(e) });
  return NextResponse.json({ error: { code: "INTERNAL", message: "Something went wrong. Please try again." } }, { status: 500 });
}

export function hasPermission(ctx: Pick<AuthContext, "permissions">, p: PermissionKey | PermissionKey[]) {
  const list = Array.isArray(p) ? p : [p];
  return list.some((x) => ctx.permissions.has(x));
}

export function requirePermission(ctx: Pick<AuthContext, "permissions">, p: PermissionKey | PermissionKey[]) {
  if (!hasPermission(ctx, p)) throw forbidden();
}

export function route<B extends z.ZodTypeAny = z.ZodUndefined, Q extends z.ZodTypeAny = z.ZodUndefined>(
  opts: Options<B, Q>,
  handler: (a: HandlerArgs<z.infer<B>, z.infer<Q>>) => Promise<unknown>,
) {
  return async (req: NextRequest, rp: RouteParams) => {
    const started = Date.now();
    try {
      if (!opts.skipCsrf) checkOrigin(req);
      const ip = clientIp(req);
      const params = rp?.params ? await rp.params : {};

      let auth: AuthContext | null = null;
      if (opts.auth !== "public") {
        auth = await resolveSession(req.cookies.get(SESSION_COOKIE)?.value);
        if (!auth || auth.mfaPending) throw unauthorized();
        if (opts.auth !== "user") requirePermission(auth, opts.auth);
        if (!auth.schoolId && !opts.allowNoSchool) throw new AppError(400, "NO_SCHOOL", "Select a school first");
      } else {
        auth = await resolveSession(req.cookies.get(SESSION_COOKIE)?.value).catch(() => null);
      }

      if (opts.rateLimit) {
        const who = opts.rateLimit.by === "user" && auth ? auth.user.id : ip;
        await rateLimit(`${opts.rateLimit.name}:${who}`, opts.rateLimit.limit, opts.rateLimit.windowSec);
      }

      const query = opts.query ? opts.query.parse(Object.fromEntries(req.nextUrl.searchParams)) : undefined;
      let body: unknown = undefined;
      if (opts.body) {
        const json = await req.json().catch(() => {
          throw new AppError(400, "BAD_JSON", "Request body must be valid JSON");
        });
        body = opts.body.parse(json);
      }

      maybeOpportunisticTick();
      const ctx = { ...(auth ?? {}), ip, schoolId: auth?.schoolId ?? "" } as Ctx;
      const result = await handler({ req, ctx, body: body as z.infer<B>, query: query as z.infer<Q>, params });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (e) {
      const res = errorResponse(e);
      if (res.status >= 500) logger.error("api failure", { path: req.nextUrl.pathname, ms: Date.now() - started });
      return res;
    }
  };
}

// Common zod helpers
export const zId = z.string().min(1).max(40);
export const zDate = z.coerce.date();
export const zPage = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  q: z.string().max(100).optional(),
});
export const paging = (p: { page: number; pageSize: number }) => ({ skip: (p.page - 1) * p.pageSize, take: p.pageSize });
