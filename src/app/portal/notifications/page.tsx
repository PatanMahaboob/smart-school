"use client";
import { useApi, post } from "@/lib/api";
import { fmtDateTime, titleCase } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorState, Loading, PageHeader } from "@/components/ui";

type I = { unread: number; items: { id: string; title: string; body: string; eventType: string; createdAt: string; readAt: string | null }[] };
export default function Page() {
  const { data, error, mutate } = useApi<I>("/api/me/inbox");
  return (
    <>
      <PageHeader title="Notifications" description="Messages from the school. WhatsApp/email copies are sent where you have opted in." actions={data?.unread ? <Button variant="outline" onClick={async () => { await post("/api/me/inbox", { ids: "all" }); mutate(); }}>Mark all read</Button> : undefined} />
      <Card>
        {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No notifications yet" /> : (
          <ul className="divide-y divide-slate-100">{data.items.map((n) => (
            <li key={n.id} className={`px-5 py-4 ${n.readAt ? "" : "bg-brand-50/50"}`}>
              <div className="flex items-center gap-2"><Badge>{titleCase(n.eventType)}</Badge><p className="font-medium">{n.title}</p>{!n.readAt && <span className="size-2 rounded-full bg-brand-600" aria-label="Unread" />}<span className="ml-auto text-xs text-slate-400">{fmtDateTime(n.createdAt)}</span></div>
              <p className="mt-1 text-sm whitespace-pre-wrap text-slate-600">{n.body}</p>
            </li>
          ))}</ul>
        )}
      </Card>
    </>
  );
}
