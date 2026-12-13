"use client";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";
import { Badge, Card, Empty, ErrorState, Loading, PageHeader } from "@/components/ui";
import { PortalGate } from "@/components/app/PortalGate";
import { useOverview } from "@/components/app/usePortal";
import { AttachmentLinks } from "@/components/app/Attachments";

function Inner() {
  const { data: o, error } = useOverview();
  if (error) return <ErrorState error={error} />;
  if (!o) return <Loading />;
  return (
    <>
      <PageHeader title="Announcements" description="Notices for the whole school and for your child's class" />
      {o.announcements.length === 0 ? <Card><Empty title="No announcements" /></Card> : (
        <div className="space-y-3">{o.announcements.map((a) => (
          <Card key={a.id} className="p-5" data-testid="portal-announcement">
            <div className="flex flex-wrap items-center gap-2"><Badge tone={a.type === "HOLIDAY" ? "purple" : a.type === "EMERGENCY" ? "red" : "blue"}>{titleCase(a.type)}</Badge><h2 className="font-semibold">{a.title}</h2><span className="ml-auto text-xs text-slate-400">{fmtDateTime(a.publishedAt)}</span></div>
            {a.eventDate && <p className="mt-2 text-sm font-medium">{fmtDate(a.eventDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}{a.eventEndDate && ` – ${fmtDate(a.eventEndDate, { weekday: "long", day: "numeric", month: "long" })}`}</p>}
            <p className="mt-2 text-sm whitespace-pre-wrap text-slate-700">{a.body}</p>
            <div className="mt-2"><AttachmentLinks ids={a.attachmentIds} /></div>
          </Card>
        ))}</div>
      )}
    </>
  );
}
export default function Page() { return <PortalGate><Inner /></PortalGate>; }
