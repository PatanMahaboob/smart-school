import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { logger } from "@/server/logger";
import { feeTick, minuteTick, reconcileTick, retentionTick } from "@/server/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const jobs: Record<string, () => Promise<unknown>> = {
  minute: minuteTick,
  fees: feeTick,
  reconcile: reconcileTick,
  retention: retentionTick,
  // One call for platforms that only allow a daily cron (Vercel Hobby).
  daily: async () => ({
    minute: await minuteTick(),
    fees: await feeTick(),
    reconcile: await reconcileTick(),
    retention: await retentionTick(),
  }),
};

function authorised(req: NextRequest) {
  const secret = env().CRON_SECRET;
  if (!secret) return false; // closed until configured
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Scheduled jobs for deployments without the BullMQ worker. Vercel Cron calls these with GET. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  const { job } = await params;
  if (!env().CRON_SECRET) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (!authorised(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const fn = jobs[job];
  if (!fn) return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  const started = Date.now();
  try {
    const result = await fn();
    return NextResponse.json({ ok: true, job, ms: Date.now() - started, result: result ?? null });
  } catch (e) {
    logger.error("cron job failed", { job, error: String(e) });
    return NextResponse.json({ ok: false, job, error: "Job failed" }, { status: 500 });
  }
}
