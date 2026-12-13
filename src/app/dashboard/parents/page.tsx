"use client";
import Link from "next/link";
import { useState } from "react";
import { KeyRound, Pencil } from "lucide-react";
import { useApi, qs, patch, post } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { Alert, Badge, Button, Card, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, Table, useAction } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";
import { useCan } from "@/components/app/AppShell";

type P = { id: string; name: string; phone: string; whatsappNumber: string | null; email: string | null; occupation: string | null; whatsappOptIn: boolean; accountActivated: boolean; lastLoginAt: string | null; students: { student: { id: string; firstName: string; lastName: string; admissionNo: string } }[] };

export default function ParentsPage() {
  const can = useCan();
  const [f, set] = useFilters({ q: "" });
  const { data, error, mutate } = useApi<{ items: P[]; total: number }>(`/api/parents${qs({ ...f, pageSize: 25 })}`);
  const [sel, setSel] = useState<P | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", whatsappNumber: "", email: "", occupation: "", whatsappOptIn: false });
  const [link, setLink] = useState<{ name: string; link: string } | null>(null);
  const save = useAction(() => patch(`/api/parents/${sel!.id}`, { ...form, whatsappNumber: form.whatsappNumber || null, email: form.email || null, occupation: form.occupation || null }), { success: "Parent updated", onDone: () => { setSel(null); mutate(); } });
  const act = useAction((p: P) => post<{ link: string }>(`/api/parents/${p.id}/activation`).then((r) => ({ ...r, name: p.name })), { onDone: (r) => setLink(r) });
  return (
    <>
      <PageHeader title="Parents" description="Parent accounts, contact details and WhatsApp consent" />
      <Card>
        <div className="border-b border-slate-100 p-4"><Input placeholder="Search name, phone, email…" value={f.q} onChange={(e) => set({ q: e.target.value })} className="max-w-sm" aria-label="Search" /></div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No parents found" /> : (
          <>
            <Table>
              <thead><tr><th>Name</th><th>Contact</th><th>Children</th><th>WhatsApp</th><th>Portal</th><th /></tr></thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="font-medium">{p.name}{p.occupation && <div className="text-xs font-normal text-slate-500">{p.occupation}</div>}</td>
                    <td>{p.phone}{p.email && <div className="text-xs text-slate-500">{p.email}</div>}</td>
                    <td className="space-y-0.5">{p.students.map((s) => <Link key={s.student.id} href={`/dashboard/students/${s.student.id}`} className="block text-brand-700 hover:underline">{s.student.firstName} {s.student.lastName}</Link>)}</td>
                    <td><Badge tone={p.whatsappOptIn ? "green" : "gray"}>{p.whatsappOptIn ? "Opted in" : "No consent"}</Badge></td>
                    <td>{p.accountActivated ? <><Badge tone="green">Active</Badge><div className="text-xs text-slate-500">{p.lastLoginAt ? `Last login ${fmtDateTime(p.lastLoginAt)}` : "Never logged in"}</div></> : <Badge tone="amber">Not activated</Badge>}</td>
                    <td className="whitespace-nowrap">
                      {can("parents.write") && <>
                        <Button size="sm" variant="ghost" onClick={() => { setSel(p); setForm({ name: p.name, phone: p.phone, whatsappNumber: p.whatsappNumber ?? "", email: p.email ?? "", occupation: p.occupation ?? "", whatsappOptIn: p.whatsappOptIn }); }}><Pencil className="size-4" /> Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => act.run(p)}><KeyRound className="size-4" /> {p.accountActivated ? "Reset link" : "Activation link"}</Button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={f.page} pageSize={25} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
      <Modal open={!!sel} onClose={() => setSel(null)} title="Edit parent" footer={<><Button variant="ghost" onClick={() => setSel(null)}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Mobile"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="WhatsApp number"><Input value={form.whatsappNumber} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })} /></Field>
          <Field label="Email"><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Occupation"><Input value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} /></Field>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.whatsappOptIn} onChange={(e) => setForm({ ...form, whatsappOptIn: e.target.checked })} /> Consents to WhatsApp messages (recorded with timestamp)</label>
      </Modal>
      <Modal open={!!link} onClose={() => setLink(null)} title={`One-time link for ${link?.name ?? ""}`} footer={<Button onClick={() => { navigator.clipboard?.writeText(link!.link); setLink(null); }}>Copy & close</Button>}>
        <Alert tone="info">Share this link with the parent directly (valid for a limited time, single use). It lets them set their password.</Alert>
        <code className="mt-3 block rounded-lg bg-slate-100 p-3 text-xs break-all">{link?.link}</code>
      </Modal>
    </>
  );
}
