"use client";
import { use, useState } from "react";
import { CheckCircle2, Download, ExternalLink, FileText, UserPlus, XCircle } from "lucide-react";
import { useApi, post, openFile } from "@/lib/api";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";
import { Alert, Badge, Button, Card, CardHeader, ErrorState, Field, Loading, Modal, PageHeader, Select, StatusBadge, Textarea, useAction } from "@/components/ui";
import { useCan } from "@/components/app/AppShell";

type Doc = { id: string; type: string; status: string; note: string | null; fileId: string; file: { originalName: string; size: number } };
type Adm = Record<string, unknown> & {
  id: string; applicationNo: string; status: string; studentFirstName: string; studentLastName: string; dob: string; gender: string; reviewNote: string | null; createdAt: string; studentId: string | null;
  documents: Doc[]; history: { id: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string }[];
  applyingClass: { name: string; sections: { id: string; name: string; capacity: number }[] } | null;
};

const NEXT: Record<string, { to: string; label: string; tone: "primary" | "outline" | "danger"; needsNote?: boolean }[]> = {
  SUBMITTED: [{ to: "UNDER_REVIEW", label: "Start review", tone: "outline" }, { to: "DOCUMENTS_REQUESTED", label: "Request documents", tone: "outline", needsNote: true }, { to: "APPROVED", label: "Approve", tone: "primary" }, { to: "REJECTED", label: "Reject", tone: "danger", needsNote: true }],
  UNDER_REVIEW: [{ to: "DOCUMENTS_REQUESTED", label: "Request documents", tone: "outline", needsNote: true }, { to: "APPROVED", label: "Approve", tone: "primary" }, { to: "REJECTED", label: "Reject", tone: "danger", needsNote: true }],
  DOCUMENTS_REQUESTED: [{ to: "UNDER_REVIEW", label: "Resume review", tone: "outline" }, { to: "APPROVED", label: "Approve", tone: "primary" }, { to: "REJECTED", label: "Reject", tone: "danger", needsNote: true }],
  APPROVED: [{ to: "REJECTED", label: "Reject", tone: "danger", needsNote: true }],
};

const Row = ({ k, v }: { k: string; v: unknown }) => (
  <div className="grid grid-cols-5 gap-2 py-1.5 text-sm"><dt className="col-span-2 text-slate-500">{k}</dt><dd className="col-span-3 font-medium text-slate-800">{v ? String(v) : "—"}</dd></div>
);

export default function AdmissionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const { data: a, error, mutate } = useApi<Adm>(`/api/admissions/${id}`);
  const [action, setAction] = useState<(typeof NEXT)[string][number] | null>(null);
  const [note, setNote] = useState("");
  const [enrolOpen, setEnrolOpen] = useState(false);
  const [section, setSection] = useState("");
  const [enrolled, setEnrolled] = useState<{ admissionNo: string; activationLink: string | null; parentAccountCreated: boolean } | null>(null);

  const status = useAction((to: string, n?: string) => post(`/api/admissions/${id}/status`, { status: to, note: n || undefined }), { success: "Status updated — parent notified", onDone: () => { setAction(null); setNote(""); mutate(); } });
  const docAct = useAction((docId: string, s: "VERIFIED" | "REJECTED") => post(`/api/admissions/${id}/documents/${docId}`, { status: s }), { onDone: () => mutate() });
  const enrol = useAction(() => post<{ admissionNo: string; activationLink: string | null; parentAccountCreated: boolean }>(`/api/admissions/${id}/enroll`, { sectionId: section }), { success: "Student enrolled", onDone: (r) => { setEnrolOpen(false); setEnrolled(r); mutate(); } });

  if (error) return <ErrorState error={error} retry={() => mutate()} />;
  if (!a) return <Loading />;
  const manage = can("admissions.manage");
  const s = (k: string) => a[k] as string | null;

  return (
    <>
      <PageHeader
        title={`${a.studentFirstName} ${a.studentLastName}`}
        description={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{a.applicationNo}</span> · {a.applyingClass?.name} · submitted {fmtDateTime(a.createdAt)} <StatusBadge status={a.status} /></span>}
        actions={<Button variant="outline" href={`/api/admissions/${id}/pdf`}><Download className="size-4" /> Application PDF</Button>}
      />
      {enrolled && (
        <Alert tone="success" title={`Enrolled with admission no. ${enrolled.admissionNo}`} className="mb-4">
          {enrolled.parentAccountCreated && enrolled.activationLink ? (
            <>A parent portal account was created. An activation message has been queued; if messaging is not configured, share this one-time link with the parent in person: <code className="break-all">{enrolled.activationLink}</code></>
          ) : "The student was linked to the parent's existing portal account."}
        </Alert>
      )}
      {a.reviewNote && <Alert tone="info" title="Latest review note" className="mb-4">{a.reviewNote}</Alert>}
      {manage && (NEXT[a.status] || a.status === "APPROVED") && (
        <Card className="mb-4 flex flex-wrap items-center gap-2 p-4">
          <span className="mr-2 text-sm font-medium text-slate-600">Actions:</span>
          {a.status === "APPROVED" && <Button onClick={() => { setSection(a.applyingClass?.sections[0]?.id ?? ""); setEnrolOpen(true); }}><UserPlus className="size-4" /> Enrol as student</Button>}
          {(NEXT[a.status] ?? []).map((n) => (
            <Button key={n.to} variant={n.tone} onClick={() => (n.needsNote ? setAction(n) : status.run(n.to))} loading={status.loading && !action}>{n.label}</Button>
          ))}
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader title="Student" />
            <dl className="grid gap-x-8 px-5 pb-4 sm:grid-cols-2">
              <Row k="Date of birth" v={fmtDate(a.dob)} /><Row k="Gender" v={titleCase(a.gender)} /><Row k="Nationality" v={s("nationality")} /><Row k="Blood group" v={s("bloodGroup")} />
              <Row k="Previous school" v={s("previousSchool")} /><Row k="Previous class" v={s("previousClass")} />
            </dl>
          </Card>
          <Card>
            <CardHeader title="Parents & contact" />
            <dl className="grid gap-x-8 px-5 pb-4 sm:grid-cols-2">
              <Row k="Father" v={s("fatherName")} /><Row k="Father's occupation" v={s("fatherOccupation")} /><Row k="Mother" v={s("motherName")} /><Row k="Mother's occupation" v={s("motherOccupation")} />
              <Row k="Guardian" v={s("guardianName")} /><Row k="Primary contact" v={s("primaryContactName")} /><Row k="Mobile" v={s("mobile")} /><Row k="WhatsApp" v={s("whatsappNumber")} />
              <Row k="Email" v={s("email")} /><Row k="WhatsApp consent" v={a.whatsappOptIn ? "Yes" : "No"} />
              <Row k="Address" v={`${s("addressLine")}, ${s("city")}, ${s("state")} ${s("pincode")}`} />
            </dl>
          </Card>
          <Card>
            <CardHeader title="Documents" description="Verify each uploaded document" />
            <ul className="divide-y divide-slate-100">
              {a.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <FileText className="size-5 text-slate-400" />
                  <div className="min-w-0 flex-1"><p className="font-medium">{titleCase(d.type)}</p><p className="truncate text-xs text-slate-500">{d.file.originalName} · {(d.file.size / 1024).toFixed(0)} KB</p></div>
                  <StatusBadge status={d.status} />
                  <Button size="sm" variant="ghost" onClick={() => openFile(d.fileId)}><ExternalLink className="size-4" /> View</Button>
                  {manage && d.status !== "VERIFIED" && <Button size="sm" variant="outline" onClick={() => docAct.run(d.id, "VERIFIED")}><CheckCircle2 className="size-4 text-emerald-600" /> Verify</Button>}
                  {manage && d.status !== "REJECTED" && <Button size="sm" variant="ghost" onClick={() => docAct.run(d.id, "REJECTED")}><XCircle className="size-4 text-red-600" /> Reject</Button>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader title="History" />
          <ol className="space-y-4 px-5 pb-5">
            {a.history.map((h) => (
              <li key={h.id} className="border-l-2 border-brand-200 pl-3">
                <div className="flex items-center gap-2"><StatusBadge status={h.toStatus} /><span className="text-xs text-slate-500">{fmtDateTime(h.createdAt)}</span></div>
                {h.note && <p className="mt-1 text-sm text-slate-600">{h.note}</p>}
              </li>
            ))}
          </ol>
          {a.studentId && <div className="border-t border-slate-100 p-4"><Button variant="outline" size="sm" href={`/dashboard/students/${a.studentId}`}>Open student profile</Button></div>}
        </Card>
      </div>

      <Modal open={!!action} onClose={() => setAction(null)} title={action?.label ?? ""} footer={<><Button variant="ghost" onClick={() => setAction(null)}>Cancel</Button><Button variant={action?.tone === "danger" ? "danger" : "primary"} disabled={note.trim().length < 3} loading={status.loading} onClick={() => action && status.run(action.to, note)}>Confirm</Button></>}>
        <Field label="Note to parent" required hint="This is included in the WhatsApp / email update to the parent.">
          <Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder={action?.to === "DOCUMENTS_REQUESTED" ? "e.g. Please upload a clearer copy of the birth certificate" : "Reason"} />
        </Field>
      </Modal>
      <Modal open={enrolOpen} onClose={() => setEnrolOpen(false)} title="Enrol student" footer={<><Button variant="ghost" onClick={() => setEnrolOpen(false)}>Cancel</Button><Button loading={enrol.loading} disabled={!section} onClick={() => enrol.run()}>Enrol</Button></>}>
        <p className="mb-4 text-sm text-slate-600">Creates the student record, links (or creates) the parent portal account and assigns a roll number in the selected section.</p>
        <Field label={`Section (${a.applyingClass?.name})`} required>
          <Select value={section} onChange={(e) => setSection(e.target.value)}>
            {a.applyingClass?.sections.map((x) => <option key={x.id} value={x.id}>{x.name} (capacity {x.capacity})</option>)}
          </Select>
        </Field>
        {!a.documents.every((d) => d.status === "VERIFIED") && <Alert tone="warning" className="mt-3">Not all documents are verified yet.</Alert>}
      </Modal>
    </>
  );
}
void Badge;
