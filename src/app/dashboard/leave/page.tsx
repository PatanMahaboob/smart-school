"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useApi, post } from "@/lib/api";
import { fmtDate, todayIso, titleCase } from "@/lib/format";
import { Button, Card, CardHeader, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, StatusBadge, Table, Textarea, useAction } from "@/components/ui";
import { useCan } from "@/components/app/AppShell";

type L = { id: string; leaveType: string; fromDate: string; toDate: string; reason: string; status: string; reviewNote: string | null; createdAt: string; staff: { name: string; employeeId: string; designation: string } };
const days = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 864e5) + 1;

function LeaveTable({ rows, actions }: { rows: L[]; actions?: (l: L) => React.ReactNode }) {
  if (!rows.length) return <Empty title="No leave applications" />;
  return (
    <Table>
      <thead><tr><th>Staff</th><th>Type</th><th>Dates</th><th>Reason</th><th>Status</th>{actions && <th />}</tr></thead>
      <tbody>{rows.map((l) => (
        <tr key={l.id}>
          <td className="font-medium">{l.staff.name}<div className="text-xs font-normal text-slate-500">{l.staff.designation}</div></td>
          <td>{titleCase(l.leaveType)}</td>
          <td className="whitespace-nowrap">{fmtDate(l.fromDate)} – {fmtDate(l.toDate)}<div className="text-xs text-slate-500">{days(l.fromDate, l.toDate)} day(s)</div></td>
          <td className="max-w-sm">{l.reason}{l.reviewNote && <p className="mt-1 text-xs text-slate-500">Note: {l.reviewNote}</p>}</td>
          <td><StatusBadge status={l.status} /></td>
          {actions && <td className="whitespace-nowrap">{actions(l)}</td>}
        </tr>
      ))}</tbody>
    </Table>
  );
}

export default function LeavePage() {
  const can = useCan();
  const mine = useApi<L[]>(can("leave.apply") ? "/api/leave?mine=1" : null);
  const all = useApi<L[]>(can("leave.approve") ? "/api/leave" : null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ leaveType: "CASUAL", fromDate: todayIso(), toDate: todayIso(), reason: "" });
  const apply = useAction(() => post("/api/leave", form), { success: "Leave application submitted", onDone: () => { setOpen(false); mine.mutate(); all.mutate(); } });
  const review = useAction((id: string, status: "APPROVED" | "REJECTED") => post(`/api/leave/${id}/review`, { status }), { success: "Leave reviewed", onDone: () => { all.mutate(); } });
  const cancel = useAction((id: string) => post(`/api/leave/${id}/cancel`), { success: "Leave cancelled", onDone: () => mine.mutate() });
  return (
    <>
      <PageHeader title="Leave" actions={can("leave.apply") && <Button onClick={() => setOpen(true)}><Plus className="size-4" /> Apply for leave</Button>} />
      <div className="space-y-6">
        {can("leave.approve") && (
          <Card>
            <CardHeader title="Approvals" description="Leave applications from staff" />
            {all.error ? <ErrorState error={all.error} /> : !all.data ? <Loading /> : (
              <LeaveTable rows={all.data} actions={(l) => l.status === "PENDING" && <>
                <Button size="sm" variant="success" onClick={() => review.run(l.id, "APPROVED")}>Approve</Button>{" "}
                <Button size="sm" variant="outline" onClick={() => review.run(l.id, "REJECTED")}>Reject</Button>
              </>} />
            )}
          </Card>
        )}
        {can("leave.apply") && (
          <Card>
            <CardHeader title="My leave" />
            {mine.error ? <ErrorState error={mine.error} /> : !mine.data ? <Loading /> : <LeaveTable rows={mine.data} actions={(l) => l.status === "PENDING" && <Button size="sm" variant="ghost" onClick={() => cancel.run(l.id)}>Cancel</Button>} />}
          </Card>
        )}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Apply for leave" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button loading={apply.loading} disabled={form.reason.trim().length < 5} onClick={() => apply.run()}>Submit</Button></>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type"><Select value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })}>{["CASUAL", "SICK", "EARNED", "OTHER"].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select></Field>
          <Field label="From"><Input type="date" value={form.fromDate} onChange={(e) => setForm({ ...form, fromDate: e.target.value })} /></Field>
          <Field label="To"><Input type="date" value={form.toDate} min={form.fromDate} onChange={(e) => setForm({ ...form, toDate: e.target.value })} /></Field>
          <Field label="Reason" required className="sm:col-span-3" hint="At least 5 characters"><Textarea rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}
