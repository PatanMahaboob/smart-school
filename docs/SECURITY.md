# Security & data protection (DPDP Act 2023)

## Controls in the application

- **Authentication**:
  - Argon2id password hashes; minimum 10 characters, letters and numbers.
  - Lock-out after 5 failed attempts for 15 minutes; login rate limited per IP.
  - Optional TOTP MFA (recommended mandatory for admins and accountants).
- **Sessions**:
  - Random tokens stored hashed in the database. Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` in production.
  - 7-day lifetime. Signing out revokes the session server-side.
- **Authorisation**:
  - Permissions per role, checked in every API handler by `route()`. Roles are editable by the Super Admin.
  - Every query is scoped to the session's school.
  - Parents and students reach only their own children, and other ids answer 404. Teachers reach only their sections.
  - The UI hides what a role cannot do, but the server enforces it regardless.
- **CSRF**: writes must carry an `Origin` that matches `APP_URL`.
- **Rate limits**: Redis rate limits on login, MFA, password reset, activation, public admission, enquiry, upload, payment-order and reminder endpoints.
- **Uploads**:
  - Accepted file types are PDF, JPEG, PNG and WEBP, detected from content, not the file name; maximum 5 MB.
  - Files are stored privately and served only after an authorisation check, or through short-lived signed URLs on S3.
- **Secrets**: integration secrets are encrypted at rest with AES-256-GCM and never returned to the browser.
- **Webhooks**: HMAC verification before any state change (Razorpay, and Meta's `X-Hub-Signature-256`).
- **Headers**: Content-Security-Policy (third-party scripts only from Razorpay Checkout; frames only Razorpay and the Google Maps embed), `frame-ancestors 'none'`, `nosniff`, a strict referrer policy, and HSTS in production. API responses are `no-store`.
- **Audit log** records:
  - sign-ins, role changes and settings or integration changes
  - admission decisions, attendance corrections, marks submission and approval
  - payments, refunds, invoice cancellations and announcements

## DPDP Act 2023: what the system supports

| Obligation | How |
|---|---|
| Notice & consent (s.5–6) | The admission form needs an explicit consent tick, and the privacy notice is at `/privacy`. WhatsApp consent is captured separately with a timestamp and can be withdrawn on the parent record. |
| Children's data (s.9) | Data is collected through the parent or guardian. There is no tracking, behavioural monitoring or advertising, and no third-party analytics scripts. |
| Purpose limitation & minimisation | Only data needed for admission, schooling, fees and communication is collected. Delivery logs are purged after the per-school retention period (Settings, default 365 days). |
| Security safeguards (s.8(5)) | See the controls above. Backups must be encrypted (see DEPLOYMENT.md). |
| Rights of the data principal (s.11–13) | Correction is done by staff in the student and parent records, and is audit-logged. Access, erasure and grievance requests go through the school office, as the privacy page says. **There is no self-service export or erasure screen yet**: process such requests manually and record them. |
| Breach notification (s.8(6)) | Use the audit log and the delivery log for investigation. The school (Data Fiduciary) must notify the Board and the affected parents. |

The school is the Data Fiduciary. Whoever hosts the platform is a Data Processor, and should sign a processing agreement with each school.

## Operational checklist

- Rotating `SESSION_SECRET` invalidates outstanding signed file links (they last minutes). It does not sign users out. Never lose `ENCRYPTION_KEY`.
- Enforce MFA for all Super Admins and School Admins.
- Review **Audit log** and **Notifications → Delivery log** weekly.
- Keep Node, PostgreSQL and the dependencies patched; run `npm audit` before each release.
