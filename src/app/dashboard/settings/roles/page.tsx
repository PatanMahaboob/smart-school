"use client";
import { useEffect, useState } from "react";
import { useApi, put } from "@/lib/api";
import { Alert, Button, Card, ErrorState, Loading, PageHeader, Tabs, useAction } from "@/components/ui";

type R = { id: string; key: string; name: string; permissions: string[] };
export default function RolesPage() {
  const { data, error, mutate } = useApi<{ permissions: Record<string, string>; roles: R[] }>("/api/roles");
  const [role, setRole] = useState("SCHOOL_ADMIN");
  const [sel, setSel] = useState<string[]>([]);
  const cur = data?.roles.find((r) => r.key === role);
  useEffect(() => { if (cur) setSel(cur.permissions); }, [cur]);
  const save = useAction(() => put("/api/roles", { roleKey: role, permissions: sel }), { success: "Permissions updated (takes effect on next request)", onDone: () => mutate() });
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;
  const groups = Object.entries(data.permissions).reduce<Record<string, [string, string][]>>((g, [k, v]) => { const p = k.split(".")[0]; (g[p] ??= []).push([k, v]); return g; }, {});
  return (
    <>
      <PageHeader title="Roles & permissions" description="Every API checks these permissions server-side; the menu only hides what a role cannot use." actions={role !== "SUPER_ADMIN" && <Button loading={save.loading} onClick={() => save.run()}>Save</Button>} />
      <Tabs tabs={data.roles.map((r) => ({ value: r.key, label: r.name }))} value={role} onChange={setRole} />
      {role === "SUPER_ADMIN" && <Alert tone="info" className="mb-4">Super administrator permissions are fixed.</Alert>}
      <Alert tone="warning" className="mb-4">Role permissions apply to every school on this installation.</Alert>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Object.entries(groups).map(([g, perms]) => (
          <Card key={g} className="p-4">
            <p className="mb-2 text-sm font-semibold capitalize">{g}</p>
            {perms.map(([k, label]) => (
              <label key={k} className="flex items-start gap-2 py-1 text-sm">
                <input type="checkbox" className="mt-0.5" disabled={role === "SUPER_ADMIN"} checked={sel.includes(k)} onChange={(e) => setSel(e.target.checked ? [...sel, k] : sel.filter((x) => x !== k))} />
                <span>{label}<span className="block font-mono text-[11px] text-slate-400">{k}</span></span>
              </label>
            ))}
          </Card>
        ))}
      </div>
    </>
  );
}
