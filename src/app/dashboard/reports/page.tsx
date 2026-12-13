"use client";
import { useEffect, useState } from "react";
import { Download, FileSpreadsheet, Play } from "lucide-react";
import { useApi, api, qs } from "@/lib/api";
import { inr, todayIso, titleCase } from "@/lib/format";
import { Alert, Button, Card, CardHeader, Empty, Field, Input, Loading, PageHeader, Select, Table } from "@/components/ui";
import { ClassSelect, SectionSelect } from "@/components/app/SectionSelect";

type Def = { key: string; label: string; filters: string[] };
type Report = { title: string; subtitle?: string; columns: { key: string; label: string; align?: string; money?: boolean }[]; rows: Record<string, unknown>[]; totals?: Record<string, unknown> };

const STATUS_OPTS: Record<string, string[]> = {
  "fee-outstanding": ["UNPAID", "PARTIAL"],
  admissions: ["SUBMITTED", "UNDER_REVIEW", "DOCUMENTS_REQUESTED", "APPROVED", "REJECTED", "ENROLLED"],
  absentees: ["ABSENT", "LATE"],
};

export default function ReportsPage() {
  const { data: defs } = useApi<Def[]>("/api/reports");
  const [key, setKey] = useState("");
  const def = defs?.find((d) => d.key === key);
  useEffect(() => { if (!key && defs?.[0]) setKey(defs[0].key); }, [defs, key]);
  const monthStart = todayIso().slice(0, 8) + "01";
  const [f, setF] = useState<Record<string, string>>({ from: monthStart, to: todayIso(), date: todayIso(), month: todayIso().slice(0, 7) });
  const { data: exams } = useApi<{ id: string; name: string; className?: string; status: string }[]>(def?.filters.includes("examinationId") ? "/api/exams" : null);
  const [report, setReport] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const params = () => Object.fromEntries((def?.filters ?? []).map((k) => [k, f[k]]));
  const run = async () => {
    setLoading(true); setErr(null);
    try { setReport(await api<Report>(`/api/reports/${key}${qs({ ...params(), format: "json" })}`)); } catch (e) { setErr((e as Error).message); setReport(null); }
    setLoading(false);
  };
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const cell = (c: Report["columns"][number], v: unknown) => (c.money ? inr(v as number) : v === null || v === undefined ? "" : String(v));
  if (!defs) return <Loading />;
  if (!defs.length) return <Empty title="No reports available for your role" />;
  return (
    <>
      <PageHeader title="Reports" description="Run on screen, or export to Excel / PDF. Exports are recorded in the audit log." />
      <Card className="mb-4 p-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Report"><Select value={key} onChange={(e) => { setKey(e.target.value); setReport(null); }}>{defs.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</Select></Field>
          {def?.filters.includes("from") && <Field label="From"><Input type="date" value={f.from} onChange={(e) => set("from", e.target.value)} /></Field>}
          {def?.filters.includes("to") && <Field label="To"><Input type="date" value={f.to} onChange={(e) => set("to", e.target.value)} /></Field>}
          {def?.filters.includes("date") && <Field label="Date"><Input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>}
          {def?.filters.includes("month") && <Field label="Month"><Input type="month" value={f.month} onChange={(e) => set("month", e.target.value)} /></Field>}
          {def?.filters.includes("classId") && <Field label="Class"><ClassSelect value={f.classId ?? ""} onChange={(v) => set("classId", v)} /></Field>}
          {def?.filters.includes("sectionId") && <Field label="Section" required={key === "attendance-monthly"}><SectionSelect value={f.sectionId ?? ""} onChange={(v) => set("sectionId", v)} allowAll={key !== "attendance-monthly"} /></Field>}
          {def?.filters.includes("status") && STATUS_OPTS[key] && <Field label="Status"><Select value={f.status ?? ""} onChange={(e) => set("status", e.target.value)}>{key !== "absentees" && <option value="">All</option>}{STATUS_OPTS[key].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select></Field>}
          {def?.filters.includes("method") && <Field label="Method"><Select value={f.method ?? ""} onChange={(e) => set("method", e.target.value)}><option value="">All</option>{["RAZORPAY", "CASH", "CHEQUE", "BANK_TRANSFER", "UPI_OFFLINE"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select></Field>}
          {def?.filters.includes("examinationId") && <Field label="Examination" required><Select value={f.examinationId ?? ""} onChange={(e) => set("examinationId", e.target.value)}><option value="">Select</option>{exams?.filter((x) => ["APPROVED", "PUBLISHED"].includes(x.status)).map((x) => <option key={x.id} value={x.id}>{x.className} · {x.name}</option>)}</Select></Field>}
          {def?.filters.includes("overdueOnly") && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.overdueOnly === "1"} onChange={(e) => set("overdueOnly", e.target.checked ? "1" : "")} /> Overdue only</label>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={run} loading={loading}><Play className="size-4" /> Run report</Button>
          <Button variant="outline" href={`/api/reports/${key}${qs({ ...params(), format: "xlsx" })}`}><FileSpreadsheet className="size-4" /> Excel</Button>
          <Button variant="outline" href={`/api/reports/${key}${qs({ ...params(), format: "pdf" })}`}><Download className="size-4" /> PDF</Button>
        </div>
      </Card>
      {err && <Alert tone="error" className="mb-4">{err}</Alert>}
      {report && (
        <Card>
          <CardHeader title={report.title} description={`${report.subtitle ?? ""} · ${report.rows.length} row(s)`} />
          {report.rows.length === 0 ? <Empty title="No data for these filters" /> : (
            <Table>
              <thead><tr>{report.columns.map((c) => <th key={c.key} className={c.align === "right" ? "text-right" : ""}>{c.label}</th>)}</tr></thead>
              <tbody>
                {report.rows.slice(0, 500).map((r, i) => <tr key={i}>{report.columns.map((c) => <td key={c.key} className={c.align === "right" || c.money ? "text-right tabular-nums" : ""}>{cell(c, r[c.key])}</td>)}</tr>)}
                {report.totals && <tr className="bg-slate-50 font-semibold">{report.columns.map((c, i) => <td key={c.key} className={c.align === "right" || c.money ? "text-right tabular-nums" : ""}>{report.totals![c.key] !== undefined ? cell(c, report.totals![c.key]) : i === 0 ? "Total" : ""}</td>)}</tr>}
              </tbody>
            </Table>
          )}
          {report.rows.length > 500 && <p className="p-4 text-sm text-slate-500">Showing the first 500 rows. Export to see all.</p>}
        </Card>
      )}
    </>
  );
}
