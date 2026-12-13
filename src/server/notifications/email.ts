import nodemailer from "nodemailer";
import type { Integration } from "../integrations";
import type { SendResult } from "./whatsapp";

export async function sendEmail(integ: Integration, to: string, subject: string, text: string): Promise<SendResult> {
  const v = integ.values;
  const transport = nodemailer.createTransport({
    host: v.host,
    port: Number(v.port || 587),
    secure: Number(v.port) === 465,
    auth: v.user ? { user: v.user, pass: v.pass } : undefined,
  });
  try {
    const info = await transport.sendMail({ from: v.from, to, subject, text });
    return { ok: true, messageId: info.messageId, raw: { accepted: info.accepted, rejected: info.rejected } };
  } catch (e) {
    const code = (e as { responseCode?: number }).responseCode;
    // SMTP 4xx = transient, 5xx = permanent
    return { ok: false, retryable: !code || (code >= 400 && code < 500), error: String((e as Error).message ?? e) };
  }
}
