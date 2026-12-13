"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { Alert, Badge, Button, Card, CardHeader, ErrorState, Field, Input, Loading, Modal, PageHeader, useAction } from "@/components/ui";

type Sch = { id: string; name: string; slug: string; code: string; city: string | null; domain: string | null; students: number; branches: { id: string; name: string; code: string; address: string | null }[] };

export default function SchoolsPage() {
  const { data, error, mutate } = useApi<Sch[]>("/api/schools");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", slug: "", code: "", city: "", adminName: "", adminEmail: "", yearName: "", start: "", end: "" });
  const [res, setRes] = useState<{ adminActivationLink?: string } | null>(null);
  const create = useAction(() => post<{ adminActivationLink?: string }>("/api/schools", { name: f.name, slug: f.slug, code: f.code, city: f.city || undefined, admin: { name: f.adminName, email: f.adminEmail }, academicYear: { name: f.yearName, startDate: f.start, endDate: f.end } }), { success: "School created", onDone: (r) => { setOpen(false); setRes(r); mutate(); } });
  const [br, setBr] = useState<{ schoolId: string; name: string; code: string; address: string } | null>(null);
  const addBranch = useAction(() => post(`/api/schools/${br!.schoolId}/branches`, { name: br!.name, code: br!.code, address: br!.address || undefined }), { success: "Branch added", onDone: () => { setBr(null); mutate(); } });
  return (
    <>
      <PageHeader title="Schools & branches" description="Each school's data is isolated. Switch school from the top bar." actions={<Button onClick={() => setOpen(true)}><Plus className="size-4" /> New school</Button>} />
      {res?.adminActivationLink && <Alert tone="success" className="mb-4" title="School administrator account created">Share this one-time activation link: <code className="break-all">{res.adminActivationLink}</code></Alert>}
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((s) => (
            <Card key={s.id}>
              <CardHeader title={s.name} description={<span>{s.city} · code <b>{s.code}</b> · /{s.slug} {s.domain && `· ${s.domain}`}</span>} actions={<Badge tone="blue">{s.students} students</Badge>} />
              <div className="px-5 pb-5">
                <p className="label">Branches</p>
                <ul className="mb-3 space-y-1 text-sm">{s.branches.length ? s.branches.map((b) => <li key={b.id}>{b.name} <span className="text-xs text-slate-400">{b.code}</span></li>) : <li className="text-slate-500">Single campus</li>}</ul>
                <Button size="sm" variant="outline" onClick={() => setBr({ schoolId: s.id, name: "", code: "", address: "" })}><Plus className="size-4" /> Add branch</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal size="lg" open={open} onClose={() => setOpen(false)} title="New school" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button loading={create.loading} onClick={() => create.run()}>Create</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="School name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="City"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
          <Field label="URL slug" hint="lowercase, e.g. sunrise-school"><Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} /></Field>
          <Field label="Code" hint="2–6 capital letters (used in numbering)"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
          <Field label="Admin name" required><Input value={f.adminName} onChange={(e) => setF({ ...f, adminName: e.target.value })} /></Field>
          <Field label="Admin email" required><Input type="email" value={f.adminEmail} onChange={(e) => setF({ ...f, adminEmail: e.target.value })} /></Field>
          <Field label="Academic year" hint="e.g. 2026-27"><Input value={f.yearName} onChange={(e) => setF({ ...f, yearName: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2"><Field label="Starts"><Input type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field><Field label="Ends"><Input type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field></div>
        </div>
      </Modal>
      <Modal open={!!br} onClose={() => setBr(null)} title="Add branch" footer={<><Button variant="ghost" onClick={() => setBr(null)}>Cancel</Button><Button loading={addBranch.loading} onClick={() => addBranch.run()}>Add</Button></>}>
        {br && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><Input value={br.name} onChange={(e) => setBr({ ...br, name: e.target.value })} /></Field>
          <Field label="Code"><Input value={br.code} onChange={(e) => setBr({ ...br, code: e.target.value.toUpperCase() })} /></Field>
          <Field label="Address" className="sm:col-span-2"><Input value={br.address} onChange={(e) => setBr({ ...br, address: e.target.value })} /></Field>
        </div>}
      </Modal>
    </>
  );
}
