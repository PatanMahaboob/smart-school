"use client";
import { useState } from "react";
import { useApi, qs, patch } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, Select, StatusBadge, Table, Textarea, useAction } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";

type E = { id: string; type: string; name: string; phone: string; email: string | null; message: string; classInterested: string | null; status: string; notes: string | null; createdAt: string };

export default function EnquiriesPage() {
  const [f, set] = useFilters({ status: "", q: "" });
  const { data, error, mutate } = useApi<{ items: E[]; total: number; counts: Record<string, number> }>(`/api/enquiries${qs({ ...f, pageSize: 25 })}`);
  const [sel, setSel] = useState<E | null>(null);
  const [form, setForm] = useState({ status: "NEW", notes: "" });
  const save = useAction(() => patch(`/api/enquiries/${sel!.id}`, { status: form.status, notes: form.notes || undefined }), { success: "Enquiry updated", onDone: () => { setSel(null); mutate(); } });
  return (
    <>
      <PageHeader title="Enquiries" description="Contact and admission enquiries from the website" />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Search name or phone…" value={f.q} onChange={(e) => set({ q: e.target.value })} className="max-w-xs" aria-label="Search" />
          {["", "NEW", "CONTACTED", "CLOSED"].map((s) => (
            <button key={s} className={`chip ${f.status === s ? "chip-active" : ""}`} onClick={() => set({ status: s })}>{s ? s.toLowerCase() : "all"} {s && <span className="ml-1 opacity-70">{data?.counts[s] ?? 0}</span>}</button>
          ))}
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No enquiries" /> : (
          <>
            <Table>
              <thead><tr><th>Received</th><th>Name</th><th>Type</th><th>Message</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{fmtDateTime(e.createdAt)}</td>
                    <td><p className="font-medium">{e.name}</p><p className="text-xs text-slate-500">{e.phone}{e.email && ` · ${e.email}`}</p></td>
                    <td><Badge tone={e.type === "ADMISSION" ? "blue" : "gray"}>{e.type.toLowerCase()}</Badge>{e.classInterested && <p className="mt-1 text-xs text-slate-500">{e.classInterested}</p>}</td>
                    <td className="max-w-md"><p className="line-clamp-2">{e.message}</p></td>
                    <td><StatusBadge status={e.status} /></td>
                    <td><Button size="sm" variant="outline" onClick={() => { setSel(e); setForm({ status: e.status, notes: e.notes ?? "" }); }}>Update</Button></td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={f.page} pageSize={25} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
      <Modal open={!!sel} onClose={() => setSel(null)} title={`Enquiry from ${sel?.name ?? ""}`} footer={<><Button variant="ghost" onClick={() => setSel(null)}>Cancel</Button><Button loading={save.loading} onClick={() => save.run()}>Save</Button></>}>
        <p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-wrap text-slate-700">{sel?.message}</p>
        <div className="space-y-4">
          <Field label="Status"><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="NEW">New</option><option value="CONTACTED">Contacted</option><option value="CLOSED">Closed</option></Select></Field>
          <Field label="Internal notes"><Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}
