import { NextRequest, NextResponse } from "next/server";
import { db } from "@/server/db";
import { getIntegration } from "@/server/integrations";
import { applyDeliveryStatus } from "@/server/notifications/engine";
import { verifyWhatsAppSignature } from "@/server/notifications/whatsapp";
import { safeEqual } from "@/server/crypto";
import { logger } from "@/server/logger";

/** Meta webhook verification handshake. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const token = sp.get("hub.verify_token") ?? "";
  const rows = await db.integrationSetting.findMany({ where: { provider: "whatsapp" }, select: { schoolId: true } });
  for (const sid of [null, ...rows.map((r) => r.schoolId)]) {
    const i = await getIntegration(sid, "whatsapp");
    if (sp.get("hub.mode") === "subscribe" && i.values.verifyToken && safeEqual(i.values.verifyToken, token)) {
      return new Response(sp.get("hub.challenge") ?? "", { status: 200 });
    }
  }
  return new Response("Forbidden", { status: 403 });
}

interface StatusPayload {
  entry?: { changes?: { value?: { statuses?: { id: string; status: string; timestamp: string; errors?: { title?: string; message?: string }[] }[] } }[] }[];
}

/** Delivery receipts (sent/delivered/read/failed). Signature verified with the owning school's app secret. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  let body: StatusPayload;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const statuses = body.entry?.flatMap((e) => e.changes?.flatMap((c) => c.value?.statuses ?? []) ?? []) ?? [];
  const first = statuses[0] ? await db.notification.findUnique({ where: { providerMessageId: statuses[0].id } }) : null;
  const integ = await getIntegration(first?.schoolId ?? null, "whatsapp");
  if (!integ.values.appSecret || !verifyWhatsAppSignature(integ.values.appSecret, raw, req.headers.get("x-hub-signature-256"))) {
    logger.warn("whatsapp webhook signature rejected");
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  for (const s of statuses) {
    const n = await db.notification.findUnique({ where: { providerMessageId: s.id }, select: { schoolId: true } });
    if (n && first && n.schoolId !== first.schoolId) continue; // one school per signed payload
    await applyDeliveryStatus(s.id, s.status, new Date(Number(s.timestamp) * 1000), s.errors?.map((e) => e.message ?? e.title).join("; "));
  }
  return NextResponse.json({ ok: true });
}
