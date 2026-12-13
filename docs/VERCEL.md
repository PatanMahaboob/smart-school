# Deploying on Vercel

The app runs on Vercel without Redis or the BullMQ worker ("no-worker mode"). What changes:

| Concern | With a server + worker | On Vercel |
|---|---|---|
| Database | PostgreSQL | Neon Postgres (Vercel Storage → Neon), injects `DATABASE_URL` |
| Files | `local` disk or S3 | **Private Vercel Blob** (`STORAGE_DRIVER=blob`, picked automatically when `BLOB_READ_WRITE_TOKEN` or `BLOB_STORE_ID` is set). Files are never public URLs; they are streamed through the app's permission-checked `/api/files` routes. |
| Notifications due now | BullMQ job | Delivered right after the response (`after()`), in the same function |
| Delayed notifications, retries, scheduled announcements | Worker, every minute | Swept at most once a minute per instance on API traffic, plus `/api/cron/minute` |
| Fee reminders, late fees, payment reconciliation, retention | Worker schedules | `/api/cron/daily` (Vercel Cron, 03:00 IST, in `vercel.json`) |
| Rate limits | Redis (shared) | Per instance, in memory. Add `REDIS_URL` (e.g. Upstash) to share them. |
| Migrations | `npm run db:migrate` | Run on every build (`npm run vercel-build`) |

## Steps

1. **Import the repository** in Vercel (New Project → your GitHub repo). The framework is detected as Next.js; `vercel.json` sets the build command.
2. **Storage → Create → Neon (Postgres)**, connect it to the project (all environments). This adds `DATABASE_URL`.
3. **Storage → Create → Blob**, access **Private**, connect it to the project. This adds `BLOB_STORE_ID` (newer stores, authenticated with Vercel OIDC) or `BLOB_READ_WRITE_TOKEN` (older stores); either works.
4. **Settings → Environment Variables** (Production):

   | Variable | Value |
   |---|---|
   | `SESSION_SECRET` | `openssl rand -hex 32` |
   | `ENCRYPTION_KEY` | `openssl rand -base64 32` — keep a copy; losing it means re-entering every integration secret |
   | `CRON_SECRET` | `openssl rand -hex 32` — Vercel Cron sends it automatically |
   | `APP_URL` | optional; defaults to the project's production domain |
   | First deploy, demo school | `DEMO_SEED=1` and `DEMO_PASSWORD=<10+ chars>` |
   | First deploy, real school | `BOOTSTRAP_ADMIN_EMAIL=<you>`; the one-time password is printed in the build log |

   Migrations and the first-deploy initialiser use `DATABASE_URL_UNPOOLED` (direct connection) when Neon provides it. The first build runs migrations and then `prisma/deploy-init.ts`, which only does anything while the database has no school and no user. Later builds never touch the data.
5. **Redeploy** after adding the variables.
6. **Integrations** (Razorpay, WhatsApp Cloud API, SMTP) are configured after sign-in in Settings → Integrations, or as env vars. Webhook URLs are `https://<domain>/api/webhooks/razorpay` and `https://<domain>/api/webhooks/whatsapp` — see [INTEGRATIONS.md](INTEGRATIONS.md). Until configured, those channels show *Not configured*; nothing is reported as sent.

## Timeliness on the Hobby plan

Hobby allows one cron run a day. Absence alerts (sent after the correction window) and other delayed messages then go out on the next API request after they fall due, or at the daily run. For dependable timing either:

- upgrade to Pro and change the cron in `vercel.json` to `{"path": "/api/cron/minute", "schedule": "* * * * *"}` (keep the daily one), or
- point any external scheduler at `GET https://<domain>/api/cron/minute` every minute with the header `Authorization: Bearer <CRON_SECRET>`.

Each sweep processes up to 200 due notifications (oldest first); a large announcement drains over a few minutes.

## Limits to know

- Uploads are capped at 5 MB by the app; Vercel's request body limit is 4.5 MB, so files between 4.5 and 5 MB are rejected by the platform on Vercel.
- Function timeout: cron routes allow 60 s. Large bulk Excel/PDF exports are bounded by the plan's function duration.

## Reloading the demo school

The demo accounts get `DEMO_PASSWORD` once, when the demo school is first loaded; changing the variable later does not change existing passwords. To reload the demo school (this **replaces all data**): keep `DEMO_SEED=1`, set `DEMO_PASSWORD`, add `DEMO_RESEED` with any word (e.g. `1`) and redeploy. The word is remembered, so later builds do not reload again; set a different word to reload once more.
