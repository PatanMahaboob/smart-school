import { describe, expect, it, beforeAll } from "vitest";
import { Client, db, login, parentChildren } from "./helpers";

/** Mandatory #5: approved (and published) results produce downloadable report cards for the right family only. */
describe("examination results → report cards", () => {
  let admin: Client;
  let parent: Client;
  let examId: string;
  let child: { id: string; firstName: string };

  beforeAll(async () => {
    admin = await login("admin");
    parent = await login("parent");
    const kids = await parentChildren("parent");
    child = kids.find((k) => k.firstName === "Aarav")!;
    const enr = await db.studentEnrollment.findFirstOrThrow({ where: { studentId: child.id, academicYear: { isCurrent: true } }, include: { section: true } });
    const classId = enr.section.classId;
    const subjects = await db.classSubject.findMany({ where: { classId }, take: 2 });
    expect(subjects.length).toBeGreaterThan(0);
    const exam = await admin.post("/api/exams", {
      academicYearId: enr.academicYearId, classId, name: `E2E Unit Test ${Date.now() % 100000}`, type: "UNIT_TEST",
      startDate: "2026-11-02", endDate: "2026-11-06",
      subjects: subjects.map((s) => ({ subjectId: s.subjectId, maxMarks: 50, passMarks: 17 })),
    });
    examId = exam.id;
  });

  it("collects marks for every section and subject, then moves to pending approval", async () => {
    const detail = await admin.get(`/api/exams/${examId}`);
    expect(detail.status).toBe("MARKS_ENTRY");
    for (const p of detail.progress as { examSubjectId: string; sectionId: string }[]) {
      const sheet = await admin.get(`/api/marks?examSubjectId=${p.examSubjectId}&sectionId=${p.sectionId}`);
      const entries = sheet.students.map((s: { id: string }, i: number) => ({ studentId: s.id, marksObtained: i === 1 ? null : 20 + ((i * 7) % 30), isAbsent: i === 1 }));
      await admin.post("/api/marks", { examSubjectId: p.examSubjectId, sectionId: p.sectionId, submit: true, entries });
    }
    expect((await admin.get(`/api/exams/${examId}`)).status).toBe("PENDING_APPROVAL");
  });

  it("hides results from parents until they are approved and published", async () => {
    await admin.post(`/api/exams/${examId}/publish`, {}, 400); // cannot publish before approval
    await admin.post(`/api/exams/${examId}/approve`);
    expect((await parent.req("GET", `/api/report-cards/pdf?examId=${examId}&studentId=${child.id}`)).status).toBe(404);
    const res = await parent.get<{ examination: { id: string } }[]>(`/api/portal/students/${child.id}/results`);
    expect(res.some((r) => r.examination.id === examId)).toBe(false);
  });

  it("locks marks after approval", async () => {
    const p = (await admin.get(`/api/exams/${examId}`)).progress[0];
    const sheet = await admin.get(`/api/marks?examSubjectId=${p.examSubjectId}&sectionId=${p.sectionId}`);
    expect(sheet.locked).toBe(true);
    const r = await admin.req("POST", "/api/marks", { examSubjectId: p.examSubjectId, sectionId: p.sectionId, submit: false, entries: [{ studentId: sheet.students[0].id, marksObtained: 1, isAbsent: false }] });
    expect(r.status).toBe(400);
  });

  it("after publication the parent sees the result and downloads the report card PDF", async () => {
    await admin.post(`/api/exams/${examId}/publish`);
    const results = await parent.get<{ examination: { id: string }; percentage: string; grade: string; result: string; rank: number }[]>(`/api/portal/students/${child.id}/results`);
    const mine = results.find((r) => r.examination.id === examId)!;
    expect(mine).toBeTruthy();
    expect(Number(mine.percentage)).toBeGreaterThan(0);
    expect(["PASS", "FAIL"]).toContain(mine.result);
    expect(mine.rank).toBeGreaterThanOrEqual(1);

    const pdf = await parent.req("GET", `/api/report-cards/pdf?examId=${examId}&studentId=${child.id}`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toMatch(/filename=".*\.pdf"/);
    const buf = Buffer.from(await pdf.arrayBuffer());
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");

    const n = await db.notification.count({ where: { eventType: "RESULT_PUBLISHED", relatedId: { in: (await db.reportCard.findMany({ where: { examinationId: examId, studentId: child.id } })).map((c) => c.id) } } });
    expect(n).toBeGreaterThan(0);
  });

  it("does not give another family this child's report card", async () => {
    const other = await login("parent2");
    expect((await other.req("GET", `/api/report-cards/pdf?examId=${examId}&studentId=${child.id}`)).status).toBe(404);
  });
});
