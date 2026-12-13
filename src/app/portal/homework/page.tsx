"use client";
import { useState } from "react";
import { useApi, post } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorState, Field, Loading, Modal, PageHeader, StatusBadge, Textarea, useAction } from "@/components/ui";
import { PortalGate } from "@/components/app/PortalGate";
import { useChild } from "@/components/app/ChildContext";
import { AttachmentLinks, AttachmentPicker, type Att } from "@/components/app/Attachments";
import { useCan } from "@/components/app/AppShell";

type HW = { id: string; title: string; description: string; dueDate: string; subjectName: string; allowSubmission: boolean; attachmentIds: string[]; teacher: { staff: { name: string } }; submissions: { id: string; text: string | null; attachmentIds: string[]; submittedAt: string; status: string; feedback: string | null }[] };

function Inner() {
  const can = useCan();
  const { child } = useChild();
  const { data, error, mutate } = useApi<HW[]>(`/api/portal/students/${child!.id}/homework`);
  const [sub, setSub] = useState<HW | null>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Att[]>([]);
  const submit = useAction(() => post(`/api/homework/${sub!.id}/submit`, { text: text || undefined, attachmentIds: files.map((f) => f.id) }), { success: "Homework submitted", onDone: () => { setSub(null); mutate(); } });
  const student = can("portal.student");
  const today = new Date(new Date().toDateString());
  return (
    <>
      <PageHeader title="Homework" />
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.length === 0 ? <Card><Empty title="No homework assigned" /></Card> : (
        <div className="space-y-3">
          {data.map((h) => {
            const s = h.submissions[0];
            const past = new Date(h.dueDate) < today;
            return (
              <Card key={h.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2"><Badge tone="blue">{h.subjectName}</Badge><h2 className="font-semibold">{h.title}</h2></div>
                    <p className="mt-1 text-xs text-slate-500">By {h.teacher.staff.name} · due <span className={past && !s ? "font-medium text-red-700" : ""}>{fmtDate(h.dueDate)}</span></p>
                  </div>
                  <div className="flex items-center gap-2">
                    {s ? <StatusBadge status={s.status} /> : h.allowSubmission ? <Badge tone={past ? "red" : "amber"}>{past ? "Not submitted" : "Pending"}</Badge> : <Badge>Submit in class</Badge>}
                    {student && h.allowSubmission && <Button size="sm" variant={s ? "outline" : "primary"} onClick={() => { setSub(h); setText(s?.text ?? ""); setFiles([]); }}>{s ? "Resubmit" : "Submit"}</Button>}
                  </div>
                </div>
                <p className="mt-3 text-sm whitespace-pre-wrap text-slate-700">{h.description}</p>
                <div className="mt-2"><AttachmentLinks ids={h.attachmentIds} /></div>
                {s && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm"><p className="text-xs text-slate-500">Submitted {fmtDateTime(s.submittedAt)}</p>{s.text && <p className="mt-1 whitespace-pre-wrap">{s.text}</p>}<AttachmentLinks ids={s.attachmentIds} label="File" />{s.feedback && <p className="mt-2 text-sm"><b>Teacher&apos;s feedback:</b> {s.feedback}</p>}</div>}
              </Card>
            );
          })}
        </div>
      )}
      <Modal open={!!sub} onClose={() => setSub(null)} title={`Submit — ${sub?.title ?? ""}`} footer={<><Button variant="ghost" onClick={() => setSub(null)}>Cancel</Button><Button loading={submit.loading} disabled={!text.trim() && !files.length} onClick={() => submit.run()}>Submit</Button></>}>
        <Field label="Your answer"><Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div className="mt-4"><p className="label">Attach files (photo of your work or PDF)</p><AttachmentPicker value={files} onChange={setFiles} /></div>
      </Modal>
    </>
  );
}
export default function Page() { return <PortalGate><Inner /></PortalGate>; }
