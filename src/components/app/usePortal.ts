"use client";
import { useApi } from "@/lib/api";
import { useChild } from "./ChildContext";

export type Overview = {
  student: { id: string; name: string; admissionNo: string; dob: string; bloodGroup: string | null; className: string | null; rollNo: number | null };
  attendance: { present: number; absent: number; late: number; leave: number; total: number; percentage: number };
  recentAttendance: { date: string; status: string; remark: string | null }[];
  fees: {
    outstandingTotal: number; nextDue: { id: string; title: string; dueDate: string; balance: string } | null;
    invoices: { id: string; invoiceNo: string; title: string; dueDate: string; total: string; amountPaid: string; lateFee: string; discountTotal: string; status: string; balance: string }[];
    payments: { id: string; amount: string; method: string; status: string; paidAt: string | null; gatewayPaymentId: string | null; refundedAmount: string; receipt: { receiptNo: string } | null; invoice: { invoiceNo: string; title: string } }[];
  };
  announcements: { id: string; type: string; title: string; body: string; publishedAt: string; eventDate: string | null; eventEndDate: string | null; attachmentIds: string[] }[];
  homework: { id: string; title: string; dueDate: string; subjectName: string }[];
  upcomingExams: { id: string; name: string; startDate: string; endDate: string; subjects: { name: string; date: string | null; maxMarks: string }[] }[];
  results: { id: string; percentage: string; grade: string; result: string; rank: number | null; totalObtained: string; totalMax: string; examination: { id: string; name: string } }[];
  timetable: { id: string; dayOfWeek: number; period: number; startTime: string; endTime: string; subjectName: string }[];
};

export function useOverview() {
  const { child } = useChild();
  return { child, ...useApi<Overview>(child ? `/api/portal/students/${child.id}/overview` : null) };
}
