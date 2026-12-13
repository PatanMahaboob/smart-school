# Deployment

## Processes

| Process | Command | Notes |
|---|---|---|
| Web | `npm run build` then `npm start` | Stateless; run 2+ instances behind a load balancer / reverse proxy with TLS. |
| Worker | `npm run worker` | **Required.** Delivers notifications and runs scheduled jobs. Run exactly one or more (jobs are idempotent and claimed atomically). |
| PostgreSQL 14+ | | Source of truth, including the notification queue state. |
| Redis 6+ | | BullMQ queues and rate-limit counters. Losing Redis loses no data: the worker's minute sweeper re-delivers due notifications from PostgreSQL. |

The worker schedules:

| Job | When | What it does |
|---|---|---|
| minute | every minute | Publishes scheduled announcements and delivers due notifications. This is the safety net behind the delayed BullMQ jobs. |
| fees | hourly | Applies late fees and queues fee reminders for each school, using that school's time zone. Idempotent per invoice, offset and day. |
| reconcile | every 30 min | Asks Razorpay about orders older than 10 minutes that never got a webhook. Orders abandoned for over 24 hours are marked failed. |
| retention | 02:30 IST | Deletes expired sessions and tokens, and delivery logs older than the school's retention period. |

## First installation

```bash
cp .env.example .env        # production values; NODE_ENV=production is set by `npm start`
npm ci
npx prisma migrate deploy
BOOTSTRAP_ADMIN_EMAIL=you@yourschool.in npm run db:bootstrap
```

`db:bootstrap` is safe to re-run and never deletes data. It creates:

- the permissions, the seven system roles and the default message templates
- the first Super Admin, with a one-time password printed once

Then:

1. Sign in as the Super Admin. Change the password and enable MFA under **Profile & security**.
2. Go to **Settings → Schools**, create the school, and send the school admin their activation link.
3. Go to **Settings → Integrations** and enter the Razorpay, WhatsApp and SMTP credentials (see [INTEGRATIONS.md](INTEGRATIONS.md)).
4. As the school admin, set up the following under Settings:
   - academic year, classes, sections and subjects
   - fee structures
   - absence-alert time, fee-reminder offsets and grading scale
   - website content (CMS)

Never run `npm run db:seed` on a real database: it empties every table. It refuses when `NODE_ENV=production`.

## Reverse proxy

- Terminate TLS. HSTS is sent by the app in production.
- Forward `Host` and `X-Forwarded-For`. Rate limits and audit logs use the first `X-Forwarded-For` address, so the proxy must **overwrite** that header, not append to a client-supplied one.
- `APP_URL` must be the public origin. The CSRF check compares the request `Origin` with it.
- Set the request body limit to at least 6 MB (uploads are capped at 5 MB).
- Point each school's custom domain at the app and enter it on the school's record. The public site picks the school by `Host`.

## Files

- `STORAGE_DRIVER=local`: `STORAGE_DIR` must be on persistent storage and included in backups. It holds admission documents, photos and attachments, all of them private.
- `STORAGE_DRIVER=s3`: works with any S3-compatible store. Keep the bucket **private**. Files are served only through authorised routes or short-lived signed URLs.

## Backups

- **PostgreSQL**:
  - Nightly `pg_dump -Fc` plus WAL archiving (or your provider's point-in-time recovery).
  - Keep copies off-site and encrypted.
  - Test a restore every term.
- **Files**: back up `STORAGE_DIR` or enable bucket versioning.
- **`ENCRYPTION_KEY`**: store it in your secrets manager, separately from the database backups. Integration secrets cannot be decrypted without it.
- Redis does not need backups.

## Upgrades

```bash
git pull && npm ci && npx prisma migrate deploy && npm run build
# restart web instances and the worker
```

## Health checks

- `GET /api/public/admission-options` exercises the web process and the database.
- Watch the worker log for `worker started`.
- **Notifications → Delivery log** shows the counts by status. A growing **PENDING** count means the worker is not running.
