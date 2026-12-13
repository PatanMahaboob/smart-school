import { NotificationChannel, NotificationStatus, Prisma } from "@prisma/client";
import { db } from "../db";
import { getIntegration } from "../integrations";
import { logger } from "../logger";
import { enqueueNotification } from "../queue";
import { render, DEFAULT_TEMPLATES } from "./templates";
import { normalizePhone, sendWhatsAppTemplate, type SendResult } from "./whatsapp";
import { sendEmail } from "./email";

export interface Recipient {
  userId?: string | null;
  name: string;
  phone?: string | null;
  email?: string | null;
  whatsappOptIn?: boolean;
}

export interface NotifyInput {
  schoolId: string;
  eventType: string;
  recipients: Recipient[];
  variables: Record<string, string | number | null | undefined>;
  relatedType?: string;
  relatedId?: string;
  /** Idempotency base, e.g. `absence:{studentId}:{date}`. Recipient + channel are appended. */
  dedupeKey: string;
  scheduledAt?: Date;
  /** Restrict channels (default: WhatsApp → email fallback, plus in-app). */
  channels?: NotificationChannel[];
}

const BACKOFF_MIN = [1, 5, 15, 60, 180];

async function templateFor(schoolId: string, eventType: string, channel: NotificationChannel) {
  const t =
    (await db.notificationTemplate.findFirst({ where: { schoolId, eventType, channel, isActive: true } })) ??
    (await db.notificationTemplate.findFirst({ where: { schoolId: null, eventType, channel, isActive: true } }));
  if (t) return t;
  const d = DEFAULT_TEMPLATES.find((x) => x.eventType === eventType);
  if (!d) throw new Error(`No template for ${eventType}`);
  return { id: null, subject: d.title, body: d.body, providerTemplate: d.providerTemplate, variables: d.variables, language: "en" };
}

/**
 * Creates notifications (one per recipient per channel) and schedules them. Duplicate calls with
 * the same dedupeKey are no-ops thanks to the unique (schoolId, dedupeKey) constraint.
 * Returns ids of rows that were newly created.
 */
export async function notify(input: NotifyInput): Promise<string[]> {
  const scheduledAt = input.scheduledAt ?? new Date();
  const created: string[] = [];
  const allowed = input.channels ?? ["WHATSAPP", "EMAIL", "IN_APP"];

  for (const r of input.recipients) {
    const rid = r.userId ?? normalizePhone(r.phone) ?? r.email ?? r.name;
    const plan: { channel: NotificationChannel; address: string | null; status?: NotificationStatus; note?: string }[] = [];
    const phone = normalizePhone(r.phone);

    if (allowed.includes("WHATSAPP") && phone && r.whatsappOptIn) {
      plan.push({ channel: "WHATSAPP", address: phone });
    } else if (allowed.includes("EMAIL") && r.email) {
      // Email is the fallback when WhatsApp is not possible (no number or no consent).
      plan.push({ channel: "EMAIL", address: r.email });
    } else if (allowed.includes("WHATSAPP") && phone && !r.whatsappOptIn) {
      plan.push({ channel: "WHATSAPP", address: phone, status: "SKIPPED", note: "Recipient has not opted in to WhatsApp messages" });
    }
    if (allowed.includes("IN_APP") && r.userId) plan.push({ channel: "IN_APP", address: null });

    for (const p of plan) {
      const tpl = await templateFor(input.schoolId, input.eventType, p.channel);
      const vars = { ...input.variables, recipientName: r.name };
      try {
        const n = await db.notification.create({
          data: {
            schoolId: input.schoolId,
            eventType: input.eventType,
            channel: p.channel,
            templateId: tpl.id,
            recipientUserId: r.userId ?? null,
            recipientName: r.name,
            recipientAddress: p.address,
            title: render(tpl.subject ?? input.eventType, vars),
            body: render(tpl.body, vars),
            variables: vars as Prisma.InputJsonValue,
            relatedType: input.relatedType,
            relatedId: input.relatedId,
            dedupeKey: `${input.dedupeKey}:${rid}:${p.channel}`,
            scheduledAt,
            status: p.status ?? "PENDING",
            lastError: p.note,
          },
        });
        created.push(n.id);
        if (n.status === "PENDING") await enqueueNotification(n.id, scheduledAt);
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // already exists
        throw e;
      }
    }
  }
  return created;
}

/** Cancels pending notifications tied to a record (e.g. absence corrected to present). */
export async function cancelPending(schoolId: string, relatedType: string, relatedId: string, reason: string) {
  const r = await db.notification.updateMany({
    where: { schoolId, relatedType, relatedId, status: { in: ["PENDING", "QUEUED"] } },
    data: { status: "CANCELLED", lastError: reason },
  });
  return r.count;
}

/** Business-rule re-check right before sending (state may have changed since scheduling). */
async function stillRelevant(n: { eventType: string; relatedType: string | null; relatedId: string | null }) {
  if (!n.relatedId) return { ok: true as const };
  if (n.eventType === "FEE_REMINDER" || n.eventType === "FEE_INVOICE") {
    const inv = await db.studentInvoice.findUnique({ where: { id: n.relatedId } });
    if (!inv || inv.status === "PAID" || inv.status === "CANCELLED" || inv.total.lte(inv.amountPaid)) {
      return { ok: false as const, reason: "Invoice is fully paid or cancelled" };
    }
  }
  if (n.eventType === "STUDENT_ABSENT" && n.relatedType === "Attendance") {
    const a = await db.attendance.findUnique({ where: { id: n.relatedId } });
    if (!a || a.status !== "ABSENT") return { ok: false as const, reason: "Attendance no longer absent" };
  }
  if (n.relatedType === "Announcement") {
    const a = await db.announcement.findUnique({ where: { id: n.relatedId } });
    if (!a || a.status === "CANCELLED") return { ok: false as const, reason: "Announcement cancelled" };
  }
  return { ok: true as const };
}

async function log(id: string, attempt: number, status: string, detail?: string, raw?: unknown) {
  await db.notificationLog.create({
    data: {
      notificationId: id,
      attempt,
      status,
      detail: detail?.slice(0, 2000),
      providerResponse: raw === undefined ? undefined : (JSON.parse(JSON.stringify(raw)) as Prisma.InputJsonValue),
    },
  });
}

/** Creates an email (then in-app) fallback when WhatsApp cannot deliver. */
async function fallbackToEmail(n: Awaited<ReturnType<typeof db.notification.findUniqueOrThrow>>) {
  if (n.channel !== "WHATSAPP" || !n.recipientUserId) return;
  const u = await db.user.findUnique({ where: { id: n.recipientUserId }, select: { email: true } });
  if (!u?.email) return;
  try {
    const f = await db.notification.create({
      data: {
        schoolId: n.schoolId, eventType: n.eventType, channel: "EMAIL", templateId: null,
        recipientUserId: n.recipientUserId, recipientName: n.recipientName, recipientAddress: u.email,
        title: n.title, body: n.body, variables: n.variables as Prisma.InputJsonValue,
        relatedType: n.relatedType, relatedId: n.relatedId, dedupeKey: `${n.dedupeKey}:fallback-email`,
        scheduledAt: new Date(),
      },
    });
    await enqueueNotification(f.id, new Date());
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
}

/**
 * Processes one notification. Safe to call concurrently / repeatedly: the row is claimed with a
 * conditional update, so only one worker can move it to SENDING.
 */
export async function processNotification(id: string): Promise<NotificationStatus | "SKIPPED_CLAIM"> {
  const claim = await db.notification.updateMany({
    where: { id, status: { in: ["PENDING", "QUEUED"] }, scheduledAt: { lte: new Date(Date.now() + 5000) } },
    data: { status: "SENDING" },
  });
  if (claim.count === 0) return "SKIPPED_CLAIM";
  const n = await db.notification.findUniqueOrThrow({ where: { id } });
  const attempt = n.retryCount + 1;

  const rel = await stillRelevant(n);
  if (!rel.ok) {
    await db.notification.update({ where: { id }, data: { status: "CANCELLED", lastError: rel.reason } });
    await log(id, attempt, "CANCELLED", rel.reason);
    return "CANCELLED";
  }

  if (n.channel === "IN_APP") {
    await db.notification.update({ where: { id }, data: { status: "SENT", sentAt: new Date() } });
    await log(id, attempt, "SENT", "Stored in portal inbox");
    return "SENT";
  }

  const provider = n.channel === "WHATSAPP" ? "whatsapp" : "smtp";
  const integ = await getIntegration(n.schoolId, provider);
  if (!integ.configured) {
    const msg = `${n.channel === "WHATSAPP" ? "WhatsApp Cloud API" : "Email (SMTP)"} is not configured — message NOT sent`;
    await db.notification.update({ where: { id }, data: { status: "NOT_CONFIGURED", lastError: msg } });
    await log(id, attempt, "NOT_CONFIGURED", msg);
    await fallbackToEmail(n);
    return "NOT_CONFIGURED";
  }

  let result: SendResult;
  if (n.channel === "WHATSAPP") {
    const tpl = n.templateId
      ? await db.notificationTemplate.findUnique({ where: { id: n.templateId } })
      : null;
    const def = DEFAULT_TEMPLATES.find((d) => d.eventType === n.eventType);
    const name = tpl?.providerTemplate ?? def?.providerTemplate;
    const varNames = tpl?.variables ?? def?.variables ?? [];
    const vars = n.variables as Record<string, unknown>;
    if (!name) result = { ok: false, retryable: false, error: "No approved WhatsApp template mapped for this event" };
    else result = await sendWhatsAppTemplate(integ, n.recipientAddress!, name, tpl?.language ?? "en", varNames.map((k) => String(vars[k] ?? "")));
  } else {
    result = await sendEmail(integ, n.recipientAddress!, n.title, n.body);
  }

  if (result.ok) {
    await db.notification.update({
      where: { id },
      data: { status: "SENT", sentAt: new Date(), providerMessageId: result.messageId, lastError: null, retryCount: attempt - 1 },
    });
    await log(id, attempt, "SENT", `Accepted by provider (${result.messageId})`, result.raw);
    return "SENT";
  }

  await log(id, attempt, "ERROR", result.error, result.raw);
  if (result.retryable && attempt <= n.maxRetries) {
    const next = new Date(Date.now() + BACKOFF_MIN[Math.min(attempt - 1, BACKOFF_MIN.length - 1)] * 60_000);
    await db.notification.update({
      where: { id },
      data: { status: "PENDING", retryCount: attempt, scheduledAt: next, nextAttemptAt: next, lastError: result.error },
    });
    await enqueueNotification(id, next, attempt);
    return "PENDING";
  }
  await db.notification.update({ where: { id }, data: { status: "FAILED", retryCount: attempt, lastError: result.error } });
  logger.warn("notification failed permanently", { id, error: result.error });
  await fallbackToEmail(n);
  return "FAILED";
}

/** Manual retry from the admin console for FAILED / NOT_CONFIGURED notifications. */
export async function retryNotification(schoolId: string, id: string) {
  const r = await db.notification.updateMany({
    where: { id, schoolId, status: { in: ["FAILED", "NOT_CONFIGURED", "CANCELLED"] } },
    data: { status: "PENDING", scheduledAt: new Date(), lastError: null, retryCount: 0 },
  });
  if (r.count) await enqueueNotification(id, new Date(), Date.now());
  return r.count > 0;
}

/** Sweeper: processes everything due (used by the worker every minute and by tests). */
export async function dispatchDue(limit = 200) {
  const due = await db.notification.findMany({
    where: { status: { in: ["PENDING", "QUEUED"] }, scheduledAt: { lte: new Date() } },
    select: { id: true },
    orderBy: { scheduledAt: "asc" },
    take: limit,
  });
  const out: Record<string, number> = {};
  for (const d of due) {
    const s = await processNotification(d.id);
    out[s] = (out[s] ?? 0) + 1;
  }
  return out;
}

/** Applies WhatsApp delivery receipts (sent / delivered / read / failed). */
export async function applyDeliveryStatus(messageId: string, status: string, ts: Date, error?: string) {
  const n = await db.notification.findUnique({ where: { providerMessageId: messageId } });
  if (!n) return false;
  const data: Prisma.NotificationUpdateInput = {};
  if (status === "delivered") Object.assign(data, { status: n.status === "READ" ? "READ" : "DELIVERED", deliveredAt: ts });
  else if (status === "read") Object.assign(data, { status: "READ", readAt: ts, deliveredAt: n.deliveredAt ?? ts });
  else if (status === "failed") Object.assign(data, { status: "FAILED", lastError: error ?? "Delivery failed" });
  else return true;
  await db.notification.update({ where: { id: n.id }, data });
  await log(n.id, n.retryCount + 1, `RECEIPT_${status.toUpperCase()}`, error);
  if (status === "failed") await fallbackToEmail(n);
  return true;
}
