"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { post } from "@/lib/api";
import { Alert, Button, Card, Field, Input, StatusBadge } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

type Track = { applicationNo: string; studentName: string; className: string; status: string; submittedAt: string; note: string | null; history: { status: string; note: string | null; at: string }[]; documents: { type: string; status: string }[] };

export function TrackForm() {
  const sp = useSearchParams();
  const [no, setNo] = useState(sp.get("no") ?? "");
  const [mobile, setMobile] = useState("");
  const [data, setData] = useState<Track | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    try {
      setData(await post<Track>("/api/public/admissions/track", { applicationNo: no, mobile }));
    } catch (x) {
      setData(null);
      setErr((x as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Application number"><Input value={no} onChange={(e) => setNo(e.target.value)} placeholder="ADM-2027-000125" required /></Field>
          <Field label="Registered mobile"><Input value={mobile} onChange={(e) => setMobile(e.target.value)} inputMode="numeric" required /></Field>
          <Button type="submit" loading={loading}>Check status</Button>
        </form>
        {err && <Alert tone="error" className="mt-4">{err}</Alert>}
      </Card>
      {data && (
        <Card className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-mono text-sm text-slate-500">{data.applicationNo}</p>
              <h2 className="text-xl font-semibold">{data.studentName}</h2>
              <p className="text-sm text-slate-600">Applying for {data.className}</p>
            </div>
            <StatusBadge status={data.status} />
          </div>
          {data.note && <Alert tone={data.status === "REJECTED" ? "error" : "warning"} className="mt-4" title="Message from the admissions office">{data.note}</Alert>}
          <h3 className="mt-6 mb-3 font-semibold">Timeline</h3>
          <ol className="relative space-y-4 border-l-2 border-brand-100 pl-5">
            {data.history.map((h, i) => (
              <li key={i}>
                <span className="absolute -left-[7px] mt-1.5 size-3 rounded-full bg-brand-600" />
                <p className="text-sm font-medium">{h.status.replace(/_/g, " ")}</p>
                <p className="text-xs text-slate-500">{fmtDateTime(h.at)}</p>
                {h.note && <p className="text-sm text-slate-600">{h.note}</p>}
              </li>
            ))}
          </ol>
          <h3 className="mt-6 mb-2 font-semibold">Documents</h3>
          <ul className="flex flex-wrap gap-2">{data.documents.map((d) => <li key={d.type} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-sm">{d.type.replace(/_/g, " ").toLowerCase()} <StatusBadge status={d.status} /></li>)}</ul>
        </Card>
      )}
    </div>
  );
}
