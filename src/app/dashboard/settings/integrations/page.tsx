"use client";
import { useState } from "react";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { useApi, put } from "@/lib/api";
import { Alert, Badge, Button, Card, CardHeader, ErrorState, Field, Input, Loading, PageHeader, useAction } from "@/components/ui";

type I = { provider: "razorpay" | "whatsapp" | "smtp"; configured: boolean; enabled: boolean; source: string; config: Record<string, string>; secretsSet: Record<string, boolean> };
const META: Record<I["provider"], { title: string; help: React.ReactNode; labels: Record<string, string> }> = {
  razorpay: {
    title: "Razorpay (online fee payments)",
    help: <>Use <b>rzp_test_</b> keys for sandbox testing, <b>rzp_live_</b> for real payments. Set the webhook URL to <code>{"{APP_URL}"}/api/webhooks/razorpay</code> with events <i>payment.captured, payment.failed, refund.processed</i> and paste its secret below.</>,
    labels: { keyId: "Key ID", keySecret: "Key secret", webhookSecret: "Webhook secret" },
  },
  whatsapp: {
    title: "WhatsApp Cloud API (Meta)",
    help: <>Official Meta Cloud API only. Messages use templates approved in Meta Business Manager. Webhook callback: <code>{"{APP_URL}"}/api/webhooks/whatsapp</code> (verify token below; subscribe to <i>messages</i>). Delivery receipts update message status.</>,
    labels: { phoneNumberId: "Phone number ID", apiVersion: "Graph API version (e.g. v21.0)", accessToken: "Permanent access token", appSecret: "App secret (webhook signature)", verifyToken: "Webhook verify token" },
  },
  smtp: {
    title: "Email (SMTP) — fallback channel",
    help: <>Used when WhatsApp is unavailable or the parent has not opted in.</>,
    labels: { host: "SMTP host", port: "Port", user: "Username", from: "From address", pass: "Password" },
  },
};

function Provider({ i, onSaved }: { i: I; onSaved: () => void }) {
  const m = META[i.provider];
  const [vals, setVals] = useState<Record<string, string>>({ ...i.config });
  const [enabled, setEnabled] = useState(i.enabled);
  const save = useAction(() => put(`/api/integrations/${i.provider}`, { enabled, values: vals }), { success: "Saved — secrets are stored encrypted", onDone: onSaved });
  const mode = i.provider === "razorpay" && i.config.keyId ? (i.config.keyId.startsWith("rzp_live_") ? "Live" : "Sandbox (test)") : null;
  return (
    <Card>
      <CardHeader
        title={<span className="flex items-center gap-2">{m.title} {i.configured ? <Badge tone="green"><CheckCircle2 className="mr-1 size-3" />Configured</Badge> : <Badge tone="amber"><CircleAlert className="mr-1 size-3" />Configuration required</Badge>}{mode && <Badge tone={mode === "Live" ? "red" : "purple"}>{mode}</Badge>}</span>}
        description={i.source === "env" ? "Currently using server environment variables. Saving here overrides them for this school." : undefined}
      />
      <div className="px-5 pb-5">
        <Alert tone="info" className="mb-4">{m.help}</Alert>
        {!i.configured && <Alert tone="warning" className="mb-4">Until this is configured, the system will not pretend to send anything: related {i.provider === "razorpay" ? "online payments are disabled for parents" : "messages are recorded as “Not configured”"}.</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          {Object.keys(i.config).map((k) => <Field key={k} label={m.labels[k] ?? k}><Input value={vals[k] ?? ""} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} autoComplete="off" /></Field>)}
          {Object.keys(i.secretsSet).map((k) => (
            <Field key={k} label={m.labels[k] ?? k} hint={i.secretsSet[k] ? "Stored — leave blank to keep" : "Not set"}>
              <Input type="password" autoComplete="new-password" placeholder={i.secretsSet[k] ? "••••••••" : ""} value={vals[k] ?? ""} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
            </Field>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Enabled</label>
          <Button loading={save.loading} onClick={() => save.run()}>Save</Button>
        </div>
      </div>
    </Card>
  );
}

export default function IntegrationsPage() {
  const { data, error, mutate } = useApi<{ school: I[] }>("/api/integrations");
  return (
    <>
      <PageHeader title="Integrations" description="Credentials are encrypted at rest (AES-256-GCM) and never sent back to the browser." />
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : <div className="space-y-4">{data.school.map((i) => <Provider key={i.provider} i={i} onSaved={() => mutate()} />)}</div>}
    </>
  );
}
