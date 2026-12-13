"use client";
import Link from "next/link";
import { use, useState } from "react";
import { CheckCircle2, Download, Megaphone, RotateCcw } from "lucide-react";
import { useApi, post, patch } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { Alert, Button, Card, CardHeader, Empty, ErrorState, Field, Loading, Modal, PageHeader, StatusBadge, Table, Textarea, useAction } from "@/components/ui";
import { useCan } from "@/components/app/AppShell";

type Detail = { id: string; name: string; className?: string; status: string; startDate: string; endDate: string; approvedAt: string | null; publishedAt: string | null; progress: { examSubjectId: string; subjectId: string; subject?: string; sectionId: string; section: string; expected: number; submitted: number }[] };
type RC = { id: string; studentId: string; student: { firstName: string; lastName: string; admissionNo: string }; sectionName?: string; totalObtained: string; totalMax: string; percentage: string; grade: string; result: string; rank: number | null; teacherRemarks: string | null; principalRemarks: string | null };

export default function ExamDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const { data: e, error, mutate } = useApi<Detail>(`/api/exams/${id}`);
  const showCards = !!e && ["APPROVED", "PUBLISHED"].includes(e.status) && (can("exams.approve") || can("results.read"));
  const cards = useApi<RC[]>(showCards ? `/api/exams/${id}/report-cards` : null);
  const reload = () => { mutate(); cards.mutate(); };
  const approve = useAction(() => post(`/api/exams/${id}/approve`), { success: "Results approved — report cards generated (not yet visible to parents)", onDone: reload });
  const publish = useAction(() => post(`/api/exams/${id}/publish`), { success: "Results published — parents are being notified", onDone: reload });
  const reopen = useAction(() => post(`/api/exams/${id}/reopen`), { success: "Marks entry reopened", onDone: reload });
  const [rc, setRc] = useState<RC | null>(null);
  const [rem, setRem] = useState({ teacherRemarks: "", principalRemarks: "" });
  const saveRem = useAction(() => patch(`/api/report-cards/${rc!.id}`, rem), { success: "Remarks saved", onDone: () => { setRc(null); cards.mutate(); } });

  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!e) return <Loading />;
  const sections = [...new Map(e.progress.map((p) => [p.sectionId, p.section])).entries()];
  const subjects = [...new Map(e.progress.map((p) => [p.examSubjectId, p.subject])).entries()];
  const total = e.progress.reduce((a, p) => a + p.expected, 0), done = e.progress.reduce((a, p) => a + p.submitted, 0);
  const editable = ["MARKS_ENTRY", "PENDING_APPROVAL"].includes(e.status);
  return (
    <>
      <PageHeader
        title={`${e.name} · ${e.className}`}
        description={<span className="flex items-center gap-2">{fmtDate(e.startDate)} – {fmtDate(e.endDate)} <StatusBadge status={e.status} />{e.publishedAt && <span className="text-xs">published {fmtDateTime(e.publishedAt)}</span>}</span>}
        actions={can("exams.approve") && <>
          {editable && <Button onClick={() => approve.run()} loading={approve.loading} disabled={done < total}><CheckCircle2 className="size-4" /> Approve results</Button>}
          {e.status === "APPROVED" && <Button variant="success" loading={publish.loading} onClick={() => confirm("Publish results? Parents and students will be able to see them and will be notified.") && publish.run()}><Megaphone className="size-4" /> Publish to parents</Button>}
          {e.status === "APPROVED" && <Button variant="outline" loading={reopen.loading} onClick={() => reopen.run()}><RotateCcw className="size-4" /> Reopen marks</Button>}
        </>}
      />
      {editable && done < total && can("exams.approve") && <Alert tone="info" className="mb-4">Approval is available once every subject teacher has submitted marks ({done}/{total} entries submitted).</Alert>}
      {e.status === "APPROVED" && <Alert tone="warning" className="mb-4">Approved but <b>not published</b>. Parents and students cannot see these results yet.</Alert>}
      <Card className="mb-4">
        <CardHeader title="Marks entry progress" description="Submitted / expected students per subject and section" />
        <Table>
          <thead><tr><th>Subject</th>{sections.map(([sid, n]) => <th key={sid}>Section {n}</th>)}</tr></thead>
          <tbody>{subjects.map(([esId, name]) => (
            <tr key={esId}>
              <td className="font-medium">{name}</td>
              {sections.map(([sid]) => {
                const p = e.progress.find((x) => x.examSubjectId === esId && x.sectionId === sid)!;
                const complete = p.expected > 0 && p.submitted === p.expected;
                return (
                  <td key={sid}>
                    <Link href={`/dashboard/exams/marks?es=${esId}&section=${sid}`} className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${complete ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"} hover:underline`}>
                      {p.submitted}/{p.expected} {complete ? "✓" : editable ? "· enter" : ""}
                    </Link>
                  </td>
                );
              })}
            </tr>
          ))}</tbody>
        </Table>
      </Card>
      {showCards && (
        <Card>
          <CardHeader title="Results & report cards" />
          {!cards.data ? <Loading /> : cards.data.length === 0 ? <Empty title="No report cards" /> : (
            <Table>
              <thead><tr><th>Rank</th><th>Student</th><th>Section</th><th>Marks</th><th>%</th><th>Grade</th><th>Result</th><th /></tr></thead>
              <tbody>{cards.data.map((c) => (
                <tr key={c.id}>
                  <td className="tabular-nums">{c.rank ?? "—"}</td>
                  <td className="font-medium">{c.student.firstName} {c.student.lastName}<div className="font-mono text-xs font-normal text-slate-400">{c.student.admissionNo}</div></td>
                  <td>{c.sectionName}</td>
                  <td className="tabular-nums">{Number(c.totalObtained)}/{Number(c.totalMax)}</td>
                  <td className="tabular-nums">{Number(c.percentage)}</td>
                  <td>{c.grade}</td>
                  <td><StatusBadge status={c.result} /></td>
                  <td className="whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => { setRc(c); setRem({ teacherRemarks: c.teacherRemarks ?? "", principalRemarks: c.principalRemarks ?? "" }); }}>Remarks</Button>
                    <Button size="sm" variant="ghost" href={`/api/report-cards/pdf?examId=${id}&studentId=${c.studentId}`}><Download className="size-4" /> PDF</Button>
                  </td>
                </tr>
              ))}</tbody>
            </Table>
          )}
        </Card>
      )}
      <Modal open={!!rc} onClose={() => setRc(null)} title={`Remarks — ${rc?.student.firstName ?? ""}`} footer={<><Button variant="ghost" onClick={() => setRc(null)}>Cancel</Button><Button loading={saveRem.loading} onClick={() => saveRem.run()}>Save</Button></>}>
        <div className="space-y-4">
          <Field label="Class teacher's remarks"><Textarea rows={3} value={rem.teacherRemarks} onChange={(ev) => setRem({ ...rem, teacherRemarks: ev.target.value })} /></Field>
          {can("exams.approve") && <Field label="Principal's remarks"><Textarea rows={3} value={rem.principalRemarks} onChange={(ev) => setRem({ ...rem, principalRemarks: ev.target.value })} /></Field>}
        </div>
      </Modal>
    </>
  );
}
