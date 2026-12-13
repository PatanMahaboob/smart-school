# Integrations

Credentials can come from environment variables, which act as the default for all schools. The Super Admin can also enter them per school, or globally, under **Dashboard → Settings → Integrations**. Values entered there:

- are stored encrypted with `ENCRYPTION_KEY`
- are never sent back to the browser (the page only shows whether each secret is set)
- are recorded in the audit log

When an integration is missing, the app says so ("configuration required") and **never reports a payment or message as successful**.

## Razorpay (online fee payments)

1. In the Razorpay Dashboard, generate API keys. Use **test mode first**: keys starting `rzp_test_` show a *Sandbox* badge in the app.
2. Enter the Key ID and Key Secret.
3. Under **Webhooks**, add the following:
   - URL: `https://<APP_URL>/api/webhooks/razorpay`
   - Secret: a random string, which you also enter in the app as the *Webhook secret*
   - Events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`
4. Do a sandbox payment from the parent portal (Fees & payments → Pay) with Razorpay's test card or UPI. Check that:
   - the invoice turns **Paid**
   - a receipt appears
   - the webhook shows as processed in **Fees → Payments**

How a payment is confirmed:

1. **Order.** The server creates the Razorpay order for the invoice balance. Only the child's own parent or fee staff can do this.
2. **Checkout callback.** The server verifies the HMAC over `order_id|payment_id`, then **fetches the payment from Razorpay** (capturing it if it is only authorised). The invoice is marked paid only if the status is `captured` and the amount matches.
3. **Webhook.** The HMAC over the raw body is checked with the school's webhook secret before anything else. Events are stored by `x-razorpay-event-id`, so redeliveries are processed once.
4. **Reconciliation.** Every 30 minutes the worker asks Razorpay about orders that are still open.
5. **Recording.** The invoice row is locked while the payment is applied, so the checkout callback and the webhook cannot double-credit. Each captured payment gets exactly one receipt (`RCT-YYYY-NNNNNN`).

Refunds go to Razorpay for online payments, and are recorded for offline ones. They need the `payments.refund` permission.

## WhatsApp Business Cloud API (Meta)

1. Set up a Meta Business account, a WhatsApp Business app and a registered phone number. Note its **Phone number ID**.
2. Create a **System User** with a permanent access token that has the `whatsapp_business_messaging` permission.
3. Create and get approval for these **message templates** (category *Utility*, language `en`). The body variables must appear in the order listed:

| Template name | Body variables, in order |
|---|---|
| `admission_submitted` | parentName, studentName, schoolName, applicationNo, trackUrl |
| `admission_status_update` | parentName, applicationNo, studentName, status, note |
| `admin_new_admission` | applicationNo, studentName, className |
| `portal_activation` | name, studentName, schoolName, admissionNo, link |
| `fee_invoice` | parentName, invoiceNo, amount, studentName, title, dueDate, payUrl |
| `fee_reminder` | parentName, balance, studentName, invoiceNo, when, payUrl |
| `payment_received` | parentName, amount, studentName, invoiceNo, receiptNo, balance, receiptUrl |
| `student_absent` | parentName, studentName, className, date |
| `result_published` | parentName, examName, studentName, percentage, grade, result, url |
| `school_announcement` | schoolName, title, summary |
| `holiday_notice` | schoolName, title, dates, summary |
| `homework_assigned` | studentName, subject, title, dueDate |

   You can change the template name, wording or language for a school under **Notifications → Templates**.
4. Enter the Phone number ID, access token, **App secret** and a **Verify token** of your choice.
5. In the Meta app, under **Webhooks**, set the callback to `https://<APP_URL>/api/webhooks/whatsapp` with the same verify token. Subscribe to `messages` to receive the sent, delivered, read and failed receipts.

Delivery rules:

- **Consent.** WhatsApp is used only for parents who have consented. The admission form and the parent record capture consent with a timestamp. Without consent, the message falls back to email, or is logged as `SKIPPED`.
- **Status.** A message is `SENT` only when Meta accepts it and returns a message id. Delivery and read status then come from the webhook.
- **Retries.** Transient errors (429, 5xx, throttling) are retried after 1, 5, 15, 60 and 180 minutes. Permanent errors mark the message `FAILED` and trigger an email fallback.
- **Last-minute check.** Every message re-checks its business rule just before sending. A fee reminder whose invoice is now paid, an absence that was corrected, or a cancelled announcement is cancelled instead of sent.
- **Throughput.** The worker limits sending to 20 messages per second.

## Email (SMTP)

Any SMTP provider (SES, SendGrid, Zoho, Google Workspace…). Enter the host, port, user, password and From address. Port 465 uses TLS; 587 uses STARTTLS. Email is the fallback channel, and the channel for parents without WhatsApp consent.
