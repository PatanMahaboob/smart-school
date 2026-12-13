import { describe, expect, it, beforeAll } from "vitest";
import { Client, db, login, parentChildren } from "./helpers";

/** Mandatory #7: a parent cannot reach another parent's student by changing ids in URLs or API calls. */
describe("parent data isolation", () => {
  let parent: Client;
  let own: string;
  let other: string;
  let otherInvoice: string;
  let otherPayment: string | undefined;

  beforeAll(async () => {
    parent = await login("parent");
    const mine = await parentChildren("parent");
    const theirs = await parentChildren("parent2");
    own = mine[0].id;
    other = theirs.find((t) => !mine.some((m) => m.id === t.id))!.id;
    expect(other).toBeTruthy();
    otherInvoice = (await db.studentInvoice.findFirstOrThrow({ where: { studentId: other, status: { in: ["UNPAID", "PARTIAL"] } } })).id;
    otherPayment = (await db.payment.findFirst({ where: { invoice: { studentId: other }, status: "CAPTURED" } }))?.id;
  });

  it("sees their own child", async () => {
    expect((await parent.req("GET", `/api/portal/students/${own}/overview`)).status).toBe(200);
    const list = await parent.get<{ id: string }[]>("/api/portal/students");
    expect(list.map((s) => s.id)).toContain(own);
    expect(list.map((s) => s.id)).not.toContain(other);
  });

  it.each([
    ["portal overview", (id: string) => `/api/portal/students/${id}/overview`],
    ["results", (id: string) => `/api/portal/students/${id}/results`],
    ["homework", (id: string) => `/api/portal/students/${id}/homework`],
    ["attendance", (id: string) => `/api/attendance/student/${id}`],
  ])("gets 404 for another family's %s", async (_n, url) => {
    const res = await parent.req("GET", url(other));
    expect(res.status).toBe(404); // not 403: the API does not even confirm the student exists
  });

  it("cannot read the student record or invoice through shared endpoints", async () => {
    expect((await parent.req("GET", `/api/students/${other}`)).status).toBe(404);
    expect((await parent.req("GET", `/api/fees/invoices/${otherInvoice}`)).status).toBe(404);
    expect((await parent.req("GET", `/api/students?q=a`)).status).toBe(403); // staff-only listing
  });

  it("cannot start a payment for another family's invoice", async () => {
    const res = await parent.req("POST", "/api/payments/order", { invoiceId: otherInvoice });
    expect(res.status).toBe(404);
    expect(await db.payment.count({ where: { invoiceId: otherInvoice, initiatedById: { not: null }, status: "CREATED" } })).toBe(0);
  });

  it("cannot download another family's receipt or report card", async () => {
    if (otherPayment) expect((await parent.req("GET", `/api/payments/${otherPayment}/receipt`)).status).toBe(404);
    const exam = await db.reportCard.findFirst({ where: { studentId: other } });
    if (exam) expect((await parent.req("GET", `/api/report-cards/pdf?examId=${exam.examinationId}&studentId=${other}`)).status).toBe(404);
  });

  it("a student account sees only itself, not siblings", async () => {
    const student = await login("student");
    const me = await student.get<{ id: string }[]>("/api/portal/students");
    expect(me).toHaveLength(1);
    const sibling = (await parentChildren("parent")).find((k) => k.id !== me[0].id);
    if (sibling) expect((await student.req("GET", `/api/portal/students/${sibling.id}/overview`)).status).toBe(404);
  });

  it("anonymous requests are rejected", async () => {
    expect((await new Client().req("GET", `/api/portal/students/${own}/overview`)).status).toBe(401);
  });

  it("cross-site POSTs with a valid session are rejected (CSRF)", async () => {
    const res = await parent.req("POST", "/api/me/inbox", { ids: "all" }, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
  });
});
