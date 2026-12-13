"use client";
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useApi, post, patch, qs } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, StatusBadge, Table, Textarea, useAction } from "@/components/ui";
import { SectionSelect, useStructure } from "@/components/app/SectionSelect";
import { AttachmentLinks, AttachmentPicker, type Att } from "@/components/app/Attachments";
import { useCan } from "@/components/app/AppShell";

type HW = { id: string; title: string; description: string; dueDate: string; sectionId: string; sectionName: string; subjectName: string; allowSubmission: boolean; attachmentIds: string[]; _count: { submissions: number }; teacher: { staff: { name: string } } };
type Subs = { homework: HW; rows: { student: { id: string; firstName: string; lastName: string }; rollNo: number; submission: { id: string; text: string | null; attachmentIds: string[]; submittedAt: string; status: string; feedback: string | null } | null }[] };

function SubmissionsModal({ hw, onClose }: { hw: HW; onClose: () => void }) {
  const { data, mutate } = useApi<Subs>(`/api/homework/${hw.id}/submissions`);
  const [fb, setFb] = useState<Record<string, string>>({});
  const review = useAction((id: string, status: "REVIEWED" | "COMPLETED") => patch(`/api/homework/submissions/${id}`, { status, feedback: fb[id] || undefined }), { success: "Feedback saved", onDone: () => mutate() });
  return (
    <Modal open size="xl" onClose={onClose} title={`Submissions — ${hw.title}`}>
      {!data ? <Loading /> : (
        <Table>
          <thead><tr><th>Roll</th><th>Student</th><th>Submission</th><th>Feedback</th><th /></tr></thead>
          <tbody>{data.rows.map((r) => (
            <tr key={r.student.id}>
              <td>{r.rollNo}</td>
              <td className="font-medium">{r.student.firstName} {r.student.lastName}</td>
              <td className="max-w-sm">{r.submission ? <>
                <p className="text-xs text-slate-500">{fmtDateTime(r.submission.submittedAt)} {new Date(r.submission.submittedAt) > new Date(hw.dueDate.slice(0, 10) + "T23:59:59+05:30") && <Badge tone="amber">Late</Badge>}</p>
                {r.submission.text && <p className="mt-1 line-clamp-3 text-sm whitespace-pre-wrap">{r.submission.text}</p>}
                <AttachmentLinks ids={r.submission.attachmentIds} label="File" />
              </> : <span className="text-xs text-slate-400">Not submitted</span>}</td>
              <td>{r.submission && <Input className="h-8 text-xs" placeholder={r.submission.feedback ?? "Feedback"} value={fb[r.submission.id] ?? ""} onChange={(e) => setFb({ ...fb, [r.submission!.id]: e.target.value })} aria-label="Feedback" />}</td>
              <td className="whitespace-nowrap">{r.submission && <><StatusBadge status={r.submission.status} /> <Button size="sm" variant="ghost" onClick={() => review.run(r.submission!.id, "REVIEWED")}>Reviewed</Button><Button size="sm" variant="ghost" onClick={() => review.run(r.submission!.id, "COMPLETED")}>Complete</Button></>}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}
    </Modal>
  );
}

export default function HomeworkPage() {
  const can = useCan();
  const [sectionId, setSectionId] = useState("");
  const { data, error, mutate } = useApi<HW[]>(`/api/homework${qs({ sectionId })}`);
  const { data: dash } = useApi<{ teacher?: { assignments: { sectionId: string; section: string; subject: string }[] } }>("/api/dashboard");
  const { data: s } = useStructure();
  const mine = useMemo(() => dash?.teacher?.assignments ?? [], [dash]);
  const sectionOnly = useMemo(() => (can("academics.manage") ? undefined : [...new Set(mine.map((a) => a.sectionId))]), [can, mine]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ sectionId: "", subjectId: "", title: "", description: "", dueDate: "", allowSubmission: true, attachments: [] as Att[] });
  const subjectsFor = (secId: string) => {
    const cls = s?.classes.find((c) => c.sections.some((x) => x.id === secId));
    const all = cls?.subjects.map((x) => ({ id: x.subjectId, name: x.subject.name })) ?? [];
    return can("academics.manage") ? all : all.filter((x) => mine.some((a) => a.sectionId === secId && a.subject === x.name));
  };
  const create = useAction(() => post("/api/homework", { ...f, attachmentIds: f.attachments.map((a) => a.id), attachments: undefined }), { success: "Homework assigned — students and parents notified in-app", onDone: () => { setOpen(false); mutate(); } });
  const [subsFor, setSubsFor] = useState<HW | null>(null);
  return (
    <>
      <PageHeader title="Homework" actions={<>
        <SectionSelect value={sectionId} onChange={setSectionId} allowAll only={sectionOnly} className="w-52" />
        {can("homework.manage") && <Button onClick={() => { setF({ sectionId: "", subjectId: "", title: "", description: "", dueDate: "", allowSubmission: true, attachments: [] }); setOpen(true); }}><Plus className="size-4" /> Assign homework</Button>}
      </>} />
      <Card>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No homework yet" /> : (
          <Table>
            <thead><tr><th>Homework</th><th>Class</th><th>Due</th><th>Submissions</th><th /></tr></thead>
            <tbody>{data.map((h) => (
              <tr key={h.id}>
                <td className="max-w-md"><p className="font-medium">{h.title}</p><p className="line-clamp-2 text-xs text-slate-500">{h.description}</p><AttachmentLinks ids={h.attachmentIds} /></td>
                <td>{h.sectionName}<div className="text-xs text-slate-500">{h.subjectName} · {h.teacher.staff.name}</div></td>
                <td className="whitespace-nowrap">{fmtDate(h.dueDate)} {new Date(h.dueDate) < new Date(new Date().toDateString()) && <Badge>Past</Badge>}</td>
                <td className="tabular-nums">{h.allowSubmission ? h._count.submissions : <span className="text-xs text-slate-400">Offline</span>}</td>
                <td>{h.allowSubmission && <Button size="sm" variant="outline" onClick={() => setSubsFor(h)}>Review</Button>}</td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      {subsFor && <SubmissionsModal hw={subsFor} onClose={() => { setSubsFor(null); mutate(); }} />}
      <Modal size="lg" open={open} onClose={() => setOpen(false)} title="Assign homework" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button loading={create.loading} disabled={!f.sectionId || !f.subjectId || f.title.length < 3 || f.description.length < 3 || !f.dueDate} onClick={() => create.run()}>Assign</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Section" required><SectionSelect value={f.sectionId} onChange={(v) => setF({ ...f, sectionId: v, subjectId: "" })} only={sectionOnly} /></Field>
          <Field label="Subject" required><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} disabled={!f.sectionId}><option value="">Select subject</option>{subjectsFor(f.sectionId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          <Field label="Title" required className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Instructions" required className="sm:col-span-2"><Textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="Due date" required><Input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.allowSubmission} onChange={(e) => setF({ ...f, allowSubmission: e.target.checked })} /> Students submit online</label>
          <div className="sm:col-span-2"><p className="label">Attachments</p><AttachmentPicker value={f.attachments} onChange={(a) => setF({ ...f, attachments: a })} /></div>
        </div>
      </Modal>
    </>
  );
}
