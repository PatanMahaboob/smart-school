import type { Integration } from "../integrations";
import { hmacHex, safeEqual } from "../crypto";

export interface SendResult {
  ok: boolean;
  messageId?: string;
  retryable?: boolean;
  error?: string;
  raw?: unknown;
}

/** Normalises Indian numbers to E.164 digits without '+', as required by the Cloud API. */
export function normalizePhone(p: string | null | undefined) {
  if (!p) return null;
  const d = p.replace(/\D/g, "");
  if (d.length === 10) return "91" + d;
  if (d.length === 12 && d.startsWith("91")) return d;
  if (d.length >= 11 && d.length <= 15) return d;
  return null;
}

/**
 * Sends an approved template message through the official WhatsApp Business Cloud API.
 * https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates
 */
export async function sendWhatsAppTemplate(
  integ: Integration,
  to: string,
  templateName: string,
  language: string,
  params: string[],
): Promise<SendResult> {
  const v = integ.values;
  const url = `https://graph.facebook.com/${v.apiVersion || "v21.0"}/${v.phoneNumberId}/messages`;
  const payload = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: language },
      components: params.length
        ? [{ type: "body", parameters: params.map((t) => ({ type: "text", text: (t || "-").slice(0, 1000) })) }]
        : [],
    },
  };
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${v.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    return { ok: false, retryable: true, error: `Network error: ${String(e)}` };
  }
  const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
  if (res.ok && json.messages?.[0]?.id) return { ok: true, messageId: json.messages[0].id, raw: json };
  // 429 / 5xx and Meta throttling codes are transient; template/recipient errors are not.
  const retryable = res.status === 429 || res.status >= 500 || [4, 80007, 130429, 131048, 131056].includes(json.error?.code ?? -1);
  return { ok: false, retryable, error: json.error?.message ?? `HTTP ${res.status}`, raw: json };
}

/** Verifies X-Hub-Signature-256 on Cloud API webhooks using the app secret. */
export function verifyWhatsAppSignature(appSecret: string, rawBody: string, header: string | null) {
  if (!header?.startsWith("sha256=")) return false;
  return safeEqual(hmacHex(appSecret, rawBody), header.slice(7));
}
