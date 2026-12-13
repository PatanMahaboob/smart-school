import { db } from "./db";
import { env } from "./env";
import { decrypt, encrypt } from "./crypto";

export type Provider = "razorpay" | "whatsapp" | "smtp";

export const PROVIDER_FIELDS: Record<Provider, { config: string[]; secrets: string[] }> = {
  razorpay: { config: ["keyId"], secrets: ["keySecret", "webhookSecret"] },
  whatsapp: { config: ["phoneNumberId", "apiVersion"], secrets: ["accessToken", "appSecret", "verifyToken"] },
  smtp: { config: ["host", "port", "user", "from"], secrets: ["pass"] },
};

function fromEnv(p: Provider): Record<string, string | undefined> {
  const e = env();
  switch (p) {
    case "razorpay":
      return { keyId: e.RAZORPAY_KEY_ID, keySecret: e.RAZORPAY_KEY_SECRET, webhookSecret: e.RAZORPAY_WEBHOOK_SECRET };
    case "whatsapp":
      return {
        phoneNumberId: e.WHATSAPP_PHONE_NUMBER_ID, apiVersion: e.WHATSAPP_API_VERSION, accessToken: e.WHATSAPP_ACCESS_TOKEN,
        appSecret: e.WHATSAPP_APP_SECRET, verifyToken: e.WHATSAPP_VERIFY_TOKEN,
      };
    case "smtp":
      return { host: e.SMTP_HOST, port: e.SMTP_PORT?.toString(), user: e.SMTP_USER, pass: e.SMTP_PASS, from: e.SMTP_FROM };
  }
}

const REQUIRED: Record<Provider, string[]> = {
  razorpay: ["keyId", "keySecret"],
  whatsapp: ["phoneNumberId", "accessToken"],
  smtp: ["host", "from"],
};

export interface Integration {
  configured: boolean;
  enabled: boolean;
  source: "school" | "global" | "env" | "none";
  values: Record<string, string | undefined>;
}

/** Resolution order: school-level DB setting → global DB setting → environment variables. */
export async function getIntegration(schoolId: string | null, provider: Provider): Promise<Integration> {
  const rows = await db.integrationSetting.findMany({
    where: { provider, OR: [{ schoolId }, { schoolId: null }] },
  });
  const row = rows.find((r) => r.schoolId === schoolId && schoolId) ?? rows.find((r) => r.schoolId === null);
  let values: Record<string, string | undefined>;
  let source: Integration["source"];
  if (row) {
    const secrets = row.secretsEnc ? (JSON.parse(decrypt(row.secretsEnc)) as Record<string, string>) : {};
    values = { ...(row.config as Record<string, string>), ...secrets };
    source = row.schoolId ? "school" : "global";
    if (!row.enabled) return { configured: false, enabled: false, source, values };
  } else {
    values = fromEnv(provider);
    source = "env";
  }
  const configured = REQUIRED[provider].every((k) => !!values[k]);
  return { configured, enabled: true, source: configured ? source : "none", values };
}

export async function saveIntegration(
  schoolId: string | null,
  provider: Provider,
  input: { enabled: boolean; values: Record<string, string | undefined> },
  userId: string,
) {
  const fields = PROVIDER_FIELDS[provider];
  const existing = await db.integrationSetting.findFirst({ where: { schoolId, provider } });
  const prevSecrets = existing?.secretsEnc ? (JSON.parse(decrypt(existing.secretsEnc)) as Record<string, string>) : {};
  const config: Record<string, string> = {};
  for (const k of fields.config) if (input.values[k]) config[k] = input.values[k]!;
  const secrets: Record<string, string> = { ...prevSecrets };
  // Blank secret fields keep the stored value (secrets are never sent back to the browser).
  for (const k of fields.secrets) if (input.values[k]) secrets[k] = input.values[k]!;
  const data = { enabled: input.enabled, config, secretsEnc: encrypt(JSON.stringify(secrets)), updatedById: userId };
  if (existing) return db.integrationSetting.update({ where: { id: existing.id }, data });
  return db.integrationSetting.create({ data: { schoolId, provider, ...data } });
}

/** Safe view for the UI: which fields are set, never their secret values. */
export async function describeIntegration(schoolId: string | null, provider: Provider) {
  const i = await getIntegration(schoolId, provider);
  const f = PROVIDER_FIELDS[provider];
  return {
    provider,
    configured: i.configured,
    enabled: i.enabled,
    source: i.source,
    config: Object.fromEntries(f.config.map((k) => [k, i.values[k] ?? ""])),
    secretsSet: Object.fromEntries(f.secrets.map((k) => [k, !!i.values[k]])),
  };
}
