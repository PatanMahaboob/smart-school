"use client";
import { useState } from "react";
import { useApi, qs } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { Card, Empty, ErrorState, Input, Loading, Modal, PageHeader, Pagination, Table } from "@/components/ui";
import { useFilters } from "@/components/app/hooks";

type L = { id: string; action: string; entity: string; entityId: string | null; ip: string | null; before: unknown; after: unknown; createdAt: string; user: { name: string; username: string } | null };
export default function AuditPage() {
  const [f, set] = useFilters({ action: "", entity: "" });
  const { data, error, mutate } = useApi<{ items: L[]; total: number }>(`/api/audit${qs({ ...f, pageSize: 50 })}`);
  const [sel, setSel] = useState<L | null>(null);
  return (
    <>
      <PageHeader title="Audit log" description="Security-sensitive and data-changing actions with before/after values" />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Input placeholder="Action contains… (e.g. payment)" value={f.action} onChange={(e) => set({ action: e.target.value })} className="max-w-xs" aria-label="Action" />
          <Input placeholder="Entity (e.g. Student)" value={f.entity} onChange={(e) => set({ entity: e.target.value })} className="max-w-xs" aria-label="Entity" />
        </div>
        {error ? <ErrorState error={error} retry={() => mutate()} /> : !data ? <Loading /> : data.items.length === 0 ? <Empty title="No entries" /> : (
          <>
            <Table>
              <thead><tr><th>When</th><th>User</th><th>Action</th><th>Entity</th><th>IP</th></tr></thead>
              <tbody>{data.items.map((l) => (
                <tr key={l.id} className="cursor-pointer" onClick={() => setSel(l)}>
                  <td className="whitespace-nowrap text-xs">{fmtDateTime(l.createdAt)}</td>
                  <td>{l.user?.name ?? "System"}<div className="text-xs text-slate-400">{l.user?.username}</div></td>
                  <td className="font-mono text-xs">{l.action}</td>
                  <td className="text-xs">{l.entity} <span className="font-mono text-slate-400">{l.entityId?.slice(0, 10)}</span></td>
                  <td className="font-mono text-xs">{l.ip}</td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination page={f.page} pageSize={50} total={data.total} onPage={(page) => set({ page })} />
          </>
        )}
      </Card>
      <Modal size="lg" open={!!sel} onClose={() => setSel(null)} title={sel?.action ?? ""}>
        {sel && <div className="grid gap-4 md:grid-cols-2">
          <div><p className="label">Before</p><pre className="max-h-96 overflow-auto rounded bg-slate-50 p-3 text-[11px]">{JSON.stringify(sel.before, null, 2) ?? "—"}</pre></div>
          <div><p className="label">After</p><pre className="max-h-96 overflow-auto rounded bg-slate-50 p-3 text-[11px]">{JSON.stringify(sel.after, null, 2) ?? "—"}</pre></div>
        </div>}
      </Modal>
    </>
  );
}
