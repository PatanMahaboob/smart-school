import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { notify, processNotification } from "@/server/notifications/engine";
import { saveIntegration } from "@/server/integrations";
import { db, school } from "./helpers";

/**
 * WhatsApp Cloud API adapter against a stubbed Graph API (no message leaves the machine).
 * Verifies what is sent, that only a provider-accepted message counts as SENT, retries on transient
 * errors and the email fallback on permanent ones.
 */
describe("WhatsApp delivery (stubbed Cloud API)", () => {
  let schoolId: string;
  let userId: string;
  const calls: { url: string; body: any; auth: string | null }[] = [];
  let reply: () => Response;

  beforeAll(async () => {
    schoolId = (await school()).id;
    userId = (await db.user.findUniqueOrThrow({ where: { username: "parent" } })).id;
    const admin = await db.user.findUniqueOrThrow({ where: { username: "superadmin" } });
    await saveIntegration(schoolId, "whatsapp", { enabled: true, values: { phoneNumberId: "1098765432", apiVersion: "v21.0", accessToken: "stub-token" } }, admin.id);
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith("https://graph.facebook.com/")) return real(input, init);
      calls.push({ url, body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get("authorization") });
      return reply();
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.integrationSetting.deleteMany({ where: { schoolId, provider: "whatsapp" } });
  });

  const make = async (tag: string) => {
    const ids = await notify({
      schoolId, eventType: "STUDENT_ABSENT",
      recipients: [{ userId, name: "Test Parent", phone: "9876543210", whatsappOptIn: true }],
      variables: { parentName: "Test Parent", studentName: "Aarav Reddy", className: "Class 5 - A", date: "08 Dec 2026" },
      dedupeKey: `wa-test:${tag}:${Date.now()}`, channels: ["WHATSAPP"],
    });
    expect(ids).toHaveLength(1);
    return ids[0];
  };

  it("sends an approved template with the right parameters and records the provider message id", async () => {
    reply = () => Response.json({ messaging_product: "whatsapp", messages: [{ id: "wamid.TEST123" }] });
    const id = await make("ok");
    expect(await processNotification(id)).toBe("SENT");
    const call = calls.at(-1)!;
    expect(call.url).toBe("https://graph.facebook.com/v21.0/1098765432/messages");
    expect(call.auth).toBe("Bearer stub-token");
    expect(call.body).toMatchObject({ messaging_product: "whatsapp", to: "919876543210", type: "template" });
    expect(JSON.stringify(call.body.template.components)).toContain("Aarav Reddy");
    const n = await db.notification.findUniqueOrThrow({ where: { id } });
    expect(n.providerMessageId).toBe("wamid.TEST123");
    expect(n.sentAt).toBeTruthy();
  });

  it("retries later on a transient error (HTTP 503) without claiming success", async () => {
    reply = () => Response.json({ error: { message: "Service unavailable", code: 2 } }, { status: 503 });
    const id = await make("retry");
    expect(await processNotification(id)).toBe("PENDING");
    const n = await db.notification.findUniqueOrThrow({ where: { id } });
    expect(n.retryCount).toBe(1);
    expect(n.sentAt).toBeNull();
    expect(n.scheduledAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("fails permanently on a template error and falls back to email", async () => {
    reply = () => Response.json({ error: { message: "Template name does not exist", code: 132001 } }, { status: 400 });
    const id = await make("fail");
    expect(await processNotification(id)).toBe("FAILED");
    const n = await db.notification.findUniqueOrThrow({ where: { id } });
    const fb = await db.notification.findFirst({ where: { dedupeKey: `${n.dedupeKey}:fallback-email` } });
    expect(fb?.channel).toBe("EMAIL");
    // SMTP is not configured in the test environment: the fallback must say so, never pretend.
    expect(await processNotification(fb!.id)).toBe("NOT_CONFIGURED");
  });

  it("skips WhatsApp for parents who have not opted in", async () => {
    const ids = await notify({
      schoolId, eventType: "STUDENT_ABSENT", recipients: [{ name: "No Consent", phone: "9876500000", whatsappOptIn: false }],
      variables: {}, dedupeKey: `wa-test:optout:${Date.now()}`, channels: ["WHATSAPP"],
    });
    const n = await db.notification.findUniqueOrThrow({ where: { id: ids[0] } });
    expect(n.status).toBe("SKIPPED");
  });
});
