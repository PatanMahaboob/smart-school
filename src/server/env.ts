import { z } from "zod";

// Hosted defaults (Vercel): links use the production domain, uploads go to Vercel Blob when a store is connected.
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined;

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  // Optional: without Redis, rate limits are per instance and notifications are delivered without BullMQ.
  REDIS_URL: z.string().optional(),
  APP_URL: z.string().url().default(vercelUrl ?? "http://localhost:3000"),
  DEFAULT_SCHOOL_SLUG: z.string().default("greenvalley"),
  SESSION_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().min(40), // base64 of 32 bytes
  STORAGE_DRIVER: z.enum(["local", "s3", "blob"]).default(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID ? "blob" : "local"), // blob = private Vercel Blob (BLOB_READ_WRITE_TOKEN, or BLOB_STORE_ID with Vercel OIDC)
  STORAGE_DIR: z.string().default("./storage"),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  // Integrations (env values act as defaults; super admin can override per school in Settings → Integrations)
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_API_VERSION: z.string().default("v21.0"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  DISABLE_QUEUE: z.string().optional(), // "1" in tests: jobs are processed inline by the test
  CRON_SECRET: z.string().optional(), // protects /api/cron/* (Vercel Cron sends it as a Bearer token)
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error("Invalid environment configuration: " + JSON.stringify(parsed.error.flatten().fieldErrors));
    }
    cached = parsed.data;
  }
  return cached;
}

/** For tests that mutate process.env. */
export function resetEnvCache() {
  cached = null;
}
