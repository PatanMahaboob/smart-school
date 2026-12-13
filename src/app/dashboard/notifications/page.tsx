"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Play, RotateCw } from "lucide-react";
import { useApi, post, put, qs } from "@/lib/api";
import { fmtDateTime, titleCase } from "@/lib/format";
import { Alert, Badge, Button, Card, CardHeader, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, Select, StatusBadge, Table, Tabs, Textarea, useAction } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";

type N = { id: string; eventType: string; channel: string; recipientName: string | null; recipientAddress: string | null; title: string; body: string; status: string; retryCount: number; scheduledAt: string; sentAt: string | null; deliveredAt: string | null; lastError: string | null; providerMessageId: string | null; createdAt: string };
type Log = { id: string; attempt: number; status: string; detail: string | null; providerResponse: unknown; createdAt: string };
type Stats = { byStatus: Record<string, number>; byChannel: Record<string, number>; channels: { whatsapp: boolean; email: boolean } };
type Tpl = { id: string; schoolId: string | null; eventType: string; channel: string; providerTemplate: string | null; language: string; subject: string | null; body: string; isActive: boolean };
const STATUSES = ["PENDING", "QUEUED", "SENDING", "SENT", "DELIVERED", "READ", "FAILED", "CANCELLED", "NOT_CONFIGURED", "SKIPPED"];

function Log_({ id }: { id: string }) {
  const { data } = useApi<N & { logs: Log[] }>(`/api/notifications/${id}`);
  if (!data) return <Loading />;
  return (
    <>
      <div className="mb-3 rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-wrap">{data.body}</div>
      <dl className="mb-4 grid grid-cols-2 gap-2 text-xs">
        <div><dt className="text-slate-500">Recipient</dt><dd>{data.recipientName} {data.recipientAddress}</dd></div>
        <div><dt className="text-slate-500">Provider message id</dt><dd className="font-mono break-all">{data.providerMessageId ?? "—"}</dd></div>
        <div><dt className="text-slate-500">Scheduled</dt><dd>{fmtDateTime(data.scheduledAt)}</dd></div>
        <div><dt className="text-slate-500">Attempts</dt><dd>{data.retryCount}</dd></div>
      </dl>
      <h3 className="mb-2 text-sm font-semibold">Delivery log</h3>
      <ol className="space-y-2 text-xs">{data.logs.map((l) => <li key={l.id} className="border-l-2 border-slate-200 pl-3"><span className="font-medium">Attempt {l.attempt} · {titleCase(l.status)}</span> · {fmtDateTime(l.createdAt)}{l.detail && <p className="text-slate-600">{l.detail}</p>}{l.providerResponse != null && <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-2 text-[11px]">{JSON.stringify(l.providerResponse, null, 1)}</pre>}</li>)}</ol>
    </>
  );
}

function Log() {
  const sp = useSearchParams();
  const [f, set] = useFilters({ status: "", channel: "", eventType: sp.get("eventType") ?? "", q: "" });
  const { data, error, mutate } = useApi<{ items: N[]; total: number }>(`/api/notifications${qs({ ...f, pageSize: 30 })}`, { refreshInterval: 15000 });
  const { data: st, mutate: ms } = useApi<Stats>("/api/notifications/stats");
  const [detail, setDetail] = useState<string | null>(null);
  const retry = useAction((id: string) => post(`/api/notifications/${id}/retry`), { success: "Re-queued", onDone: () => { mutate(); ms(); } });
  const dispatch = useAction(() => post<{ dispatched?: number }>("/api/notifications/dispatch"), { success: "Due notifications dispatched", onDone: () => { mutate(); ms(); } });
  return (
    <>
      {st && (
        <>
          {(!st.channels.whatsapp || !st.channels.email) && (
            <Alert tone="warning" className="mb-4" title="Some channels need configuration">
              {!st.channels.whatsapp && "WhatsApp Cloud API is not configured — WhatsApp messages are marked “Not configured” and nothing is sent. "}
              {!st.channels.email && "SMTP is not configured — email fallback is unavailable. "}
              In-app notifications always work. Configure channels in <a href="/dashboard/settings/integrations" className="font-medium underline">Integrations</a>.
            </Alert>
          )}
          <div className="mb-4 flex flex-wrap gap-2">{STATUSES.filter((s) => st.byStatus[s]).map((s) => <button key={s} onClick={() => set({ status: f.status === s ? "" : s })} className={`chip ${f.status === s ? "chip-active" : ""}`}>{titleCase(s)} <span className="ml-1 opacity-70">{st.byStatus[s]}</span></button>)}<span className="self-center text-xs text-slate-500">last 30 days</span></div>
        </>
      )}
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Recipient name or number/email" value={f.q} onChange={(e) => set({ q: e.target.value })} className="max-w-xs" aria-label="Search" />
          <Select value={f.channel} onChange={(e) => set({ channel: e.target.value })} className="max-w-36" aria-label="Channel"><option value="">All channels</option><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">Email</option><option value="IN_APP">In-app</option></Select>
          <Input placeholder="Event (e.g. FEE_REMINDER)" value={f.eventType} onChange={(e) => set({ eventType: e.target.value.toUpperCase() })} className="max-w-56" aria-label="Event type" />
          <Button variant="outline" className="ml-auto" loading={dispatch.loading} onClick={() => dispatch.run()}><Play className="size-4" /> Run dispatcher now</Button>
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No notifications" /> : (
          <>
            <Table>
              <thead><tr><th>Scheduled</th><th>Event</th><th>Channel</th><th>Recipient</th><th>Status</th><th /></tr></thead>
              <tbody>{data.items.map((n) => (
                <tr key={n.id}>
                  <td className="whitespace-nowrap text-xs">{fmtDateTime(n.scheduledAt)}</td>
                  <td><button onClick={() => setDetail(n.id)} className="text-left font-medium text-brand-700 hover:underline">{titleCase(n.eventType)}</button><div className="max-w-xs truncate text-xs text-slate-500">{n.title}</div></td>
                  <td><Badge>{n.channel === "IN_APP" ? "In-app" : titleCase(n.channel)}</Badge></td>
                  <td>{n.recipientName}<div className="text-xs text-slate-500">{n.recipientAddress}</div></td>
                  <td><StatusBadge status={n.status} />{n.lastError && <div className="max-w-xs truncate text-xs text-red-600" title={n.lastError}>{n.lastError}</div>}</td>
                  <td>{["FAILED", "NOT_CONFIGURED", "CANCELLED"].includes(n.status) && <Button size="sm" variant="ghost" onClick={() => retry.run(n.id)}><RotateCw className="size-4" /> Retry</Button>}</td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination page={f.page} pageSize={30} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Notification" size="lg">{detail && <Log_ id={detail} />}</Modal>
    </>
  );
}

function Templates() {
  const { data, error, mutate } = useApi<{ templates: Tpl[]; events: { eventType: string; variables: string[] }[] }>("/api/notifications/templates");
  const [edit, setEdit] = useState<Tpl | null>(null);
  const save = useAction(() => put("/api/notifications/templates", { eventType: edit!.eventType, channel: edit!.channel, providerTemplate: edit!.providerTemplate || null, language: edit!.language, subject: edit!.subject || undefined, body: edit!.body, isActive: edit!.isActive }), { success: "Template saved for this school", onDone: () => { setEdit(null); mutate(); } });
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;
  // School override wins over the system default for the same event+channel.
  const effective = new Map<string, Tpl>();
  for (const t of data.templates) { const k = `${t.eventType}:${t.channel}`; if (!effective.has(k) || t.schoolId) effective.set(k, t); }
  const vars = (e: string) => data.events.find((x) => x.eventType === e)?.variables ?? [];
  return (
    <Card>
      <CardHeader title="Message templates" description="WhatsApp business-initiated messages must use templates approved in Meta Business Manager; set the approved template name per event." />
      <Table>
        <thead><tr><th>Event</th><th>Channel</th><th>WhatsApp template</th><th>Body</th><th>Scope</th><th /></tr></thead>
        <tbody>{[...effective.values()].map((t) => (
          <tr key={t.id}>
            <td className="font-medium">{titleCase(t.eventType)}</td>
            <td><Badge>{t.channel === "IN_APP" ? "In-app" : titleCase(t.channel)}</Badge>{!t.isActive && <Badge tone="gray" className="ml-1">Off</Badge>}</td>
            <td className="font-mono text-xs">{t.channel === "WHATSAPP" ? t.providerTemplate ?? <span className="text-amber-700">not set</span> : "—"}</td>
            <td className="max-w-md"><p className="line-clamp-2 text-xs text-slate-600">{t.body}</p></td>
            <td>{t.schoolId ? <Badge tone="blue">Customised</Badge> : <Badge>Default</Badge>}</td>
            <td><Button size="sm" variant="ghost" onClick={() => setEdit({ ...t })}>Edit</Button></td>
          </tr>
        ))}</tbody>
      </Table>
      <Modal size="lg" open={!!edit} onClose={() => setEdit(null)} title={edit ? `${titleCase(edit.eventType)} · ${titleCase(edit.channel)}` : ""} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>Save</Button></>}>
        {edit && <div className="space-y-4">
          {edit.channel === "WHATSAPP" && <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Approved template name" hint="Exactly as approved in Meta"><Input value={edit.providerTemplate ?? ""} onChange={(e) => setEdit({ ...edit, providerTemplate: e.target.value })} /></Field>
            <Field label="Language code"><Input value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value })} /></Field>
          </div>}
          {edit.channel === "EMAIL" && <Field label="Subject"><Input value={edit.subject ?? ""} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} /></Field>}
          <Field label="Body" hint={edit.channel === "WHATSAPP" ? "Variables are sent as template parameters in this order" : undefined}><Textarea rows={6} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
          <p className="text-xs text-slate-500">Available variables: {vars(edit.eventType).map((v) => <code key={v} className="mr-1 rounded bg-slate-100 px-1">{`{{${v}}}`}</code>)}</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> Active</label>
        </div>}
      </Modal>
    </Card>
  );
}

function Inner() {
  const [tab, setTab] = useState<"log" | "templates">("log");
  return (
    <>
      <PageHeader title="Notifications" description="Every WhatsApp, email and in-app message with its verified delivery status. Statuses come from provider responses and webhooks — never assumed." />
      <Tabs tabs={[{ value: "log", label: "Delivery log" }, { value: "templates", label: "Templates" }]} value={tab} onChange={setTab} />
      {tab === "log" ? <Log /> : <Templates />}
    </>
  );
}
export default function NotificationsPage() { return <Suspense><Inner /></Suspense>; }
