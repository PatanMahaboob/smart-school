# Smart School — website + school management system

A multi-school (multi-tenant) platform for Indian K-12 schools:

- **Public website** with a CMS: pages, gallery, events, testimonials, announcements, SEO metadata.
- **Online admissions**:
  - Document upload, duplicate detection and application numbers (`ADM-2026-000125`).
  - Public tracking page.
  - Staff review: approve, reject or request documents.
  - Enrolment into a section, which creates the parent and student portal accounts.
  - PDF application form and Excel export.
- **Students, parents, staff**:
  - Classes, sections, subjects, teacher assignments and timetable (with clash checks).
  - Staff attendance and leave.
- **Attendance**:
  - Teachers mark today's attendance for their own sections; corrections by admins are audit-logged.
  - Absence alert to parents at a configurable time, at most one per student per day.
- **Fees**:
  - Fee structures, discounts, invoices, late fees, offline payments and refunds.
  - Razorpay online payments, verified by checkout signature, gateway fetch and capture, and a signed webhook.
  - Receipts as PDF, reconciliation, and reminders at −7/−3/0/+3 days plus custom dates. Paid invoices are never reminded.
- **Exams**:
  - Marks entry → submit → approve (grades, ranks, attendance) → publish.
  - PDF report cards.
- **Announcements**: holidays, events, emergencies; shown on the website and in portals, and sent to parents. Also **homework**, with submissions.
- **Notifications**:
  - WhatsApp Cloud API templates, with email fallback and an in-app inbox.
  - Retries with backoff, a delivery log, and a manual retry.
- **Portals**: parents (with multi-child switching) and students.
- **Dashboards & reports** (Excel/PDF), **audit log**.
- **Security**: role-based access with per-role permissions, MFA (TOTP), rate limits and CSRF checks.

Stack:

- Next.js 15 (App Router), React 19, TypeScript and Tailwind CSS 4.
- PostgreSQL with Prisma.
- Redis with BullMQ for the background worker.
- pdfkit (PDFs), exceljs (Excel exports), nodemailer (email).

## Quick start (development)

Requirements: Node 20+, PostgreSQL 14+, Redis 6+.

```bash
cp .env.example .env            # fill DATABASE_URL, SESSION_SECRET, ENCRYPTION_KEY
npm install
npx prisma migrate deploy
npm run db:seed                 # DEMO data: wipes the database first
npm run dev:all                 # web on :3000 + background worker
```

### Demo accounts (development only)

`npm run db:seed` creates a demo school, *Green Valley Public School*, with about 210 students, staff, fees, attendance, exams, announcements and CMS content. Every demo account uses the password **`Demo@2026school`**:

| Username | Role |
|---|---|
| `superadmin` | Super Admin (all schools, integrations, roles) |
| `admin`, `principal` | School Admin |
| `reception` | Receptionist (admissions, enquiries) |
| `accounts` | Accountant (fees, payments, refunds) |
| `teacher` | Teacher (class teacher of Class 5-A) |
| `parent` | Parent with two children (child switcher) |
| `parent2` | Another parent (used to check data isolation) |
| `student` | Student portal |

The seed refuses to run when `NODE_ENV=production`. For a real installation use `npm run db:bootstrap` instead; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). To host on Vercel, see [docs/VERCEL.md](docs/VERCEL.md).

## Integrations

| Integration | Without credentials | With credentials |
|---|---|---|
| Razorpay | "Online payment is not configured" is shown to parents, and the Pay buttons are disabled. Offline payments still work. | Checkout plus a verified webhook. `rzp_test_` keys are labelled *Sandbox* in the UI. |
| WhatsApp Cloud API | Messages are logged as **NOT_CONFIGURED**, never as sent, and the email fallback is attempted. | Approved templates are sent; delivery and read receipts arrive via webhook. |
| SMTP | Email is logged as NOT_CONFIGURED. | Email is sent. |

Setup steps: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Tests

```bash
npm test                        # unit tests (no services needed)
npm run build && npm run test:e2e
```

The end-to-end suite (`tests/e2e`):

- Uses `.env.test` and creates a **fresh, uniquely named database for every run**, which it migrates, seeds and drops afterwards. It never resets an existing database.
- Uses Redis DB 1 and starts the production build on `:3100`.
- Drives the app over HTTP with real session cookies.

It covers the seven acceptance scenarios:

| # | Scenario | File |
|---|---|---|
| 1 | Admission → application number + confirmation (also duplicate check, tracking, upload type check) | `01-admission.test.ts` |
| 2 | Razorpay payment → invoice paid + receipt PDF. A bad signature is rejected; redelivery is idempotent. | `02-payment.test.ts` |
| 3 | Fee reminders only for outstanding balances. A reminder queued before payment is dropped. | `03-fee-reminders.test.ts` |
| 4 | Absence → exactly one scheduled alert. Re-submits don't duplicate; a correction cancels or revives it. | `04-absence.test.ts` |
| 5 | Approved and published results → report card PDF for that family only | `05-results.test.ts` |
| 6 | Holiday announcement → website, parent portal, notifications and inbox | `06-holiday.test.ts` |
| 7 | A parent cannot reach another family's student, invoice, receipt or report card by changing ids | `07-tenancy.test.ts` |
| + | WhatsApp adapter against a stubbed Graph API: success, retry, permanent failure → email fallback, opt-out | `08-whatsapp.test.ts` |

The suite never contacts Razorpay or Meta. Webhooks are signed with the **test** secret in `.env.test`, and the Graph API is stubbed in-process. The Postgres role needs `CREATEDB`.

## Project layout

```
prisma/            schema, migrations, demo seed, production bootstrap
src/app/(site)     public website            src/app/dashboard   staff area
src/app/portal     parent/student portal     src/app/api         route handlers (all go through route())
src/server/        services, access control, payments, notifications, PDFs, jobs
src/worker/        BullMQ worker (notifications + scheduled jobs)
tests/             unit + e2e
docs/              deployment, integrations, security & DPDP
```

Every API handler goes through `route()` in `src/server/http.ts`. It applies:

- the session and permission check
- the CSRF Origin check on writes
- rate limiting
- zod validation

Tenant isolation comes from `ctx.schoolId`, which is applied by every service query. Access to a student by a parent or student is checked by `assertCanViewStudent`, which answers 404 rather than 403.
