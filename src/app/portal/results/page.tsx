"use client";
import { Download } from "lucide-react";
import { useApi } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { Button, Card, Empty, ErrorState, Loading, PageHeader, StatusBadge, Table } from "@/components/ui";
import { PortalGate } from "@/components/app/PortalGate";
import { useChild } from "@/components/app/ChildContext";

type R = { id: string; percentage: string; grade: string; result: string; rank: number | null; totalObtained: string; totalMax: string; attendancePresent: number; attendanceTotal: number; examination: { id: string; name: string; endDate: string } };
function Inner() {
  const { child } = useChild();
  const { data, error } = useApi<R[]>(`/api/portal/students/${child!.id}/results`);
  return (
    <>
      <PageHeader title="Results" description="Results appear here once the school publishes them." />
      <Card>
        {error ? <ErrorState error={error} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="No published results yet" /> : (
          <Table>
            <thead><tr><th>Examination</th><th>Marks</th><th>Percentage</th><th>Grade</th><th>Rank</th><th>Result</th><th /></tr></thead>
            <tbody>{data.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.examination.name}<div className="text-xs font-normal text-slate-500">{fmtDate(r.examination.endDate)}</div></td>
                <td className="tabular-nums">{Number(r.totalObtained)} / {Number(r.totalMax)}</td>
                <td className="font-semibold tabular-nums">{Number(r.percentage)}%</td>
                <td>{r.grade}</td>
                <td>{r.rank ?? "—"}</td>
                <td><StatusBadge status={r.result} /></td>
                <td><Button size="sm" variant="outline" href={`/api/report-cards/pdf?examId=${r.examination.id}&studentId=${child!.id}`}><Download className="size-4" /> Report card</Button></td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
export default function Page() { return <PortalGate><Inner /></PortalGate>; }
