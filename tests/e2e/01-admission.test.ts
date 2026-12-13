import { describe, expect, it } from "vitest";
import { Client, db, login, tinyPdf, tinyPng } from "./helpers";

/** Mandatory #1: a parent submits an admission application and receives an application number + confirmation. */
describe("online admission", () => {
  const visitor = new Client();
  const mobile = "98" + String(Date.now()).slice(-8);
  let applicationNo = "";
  let application: Record<string, unknown>;

  async function upload(blob: Blob, name: string) {
    const fd = new FormData();
    fd.append("file", blob, name);
    return visitor.post<{ id: string }>("/api/public/uploads", fd);
  }

  it("submits with required documents and returns an ADM-YYYY-NNNNNN number", async () => {
    const opts = await visitor.get<{ years: { id: string; classes: { id: string; name: string }[] }[] }>("/api/public/admission-options");
    const year = opts.years.find((y) => y.classes.length)!;
    const docs = [
      { type: "PHOTO", fileId: (await upload(tinyPng(), "photo.png")).id },
      { type: "BIRTH_CERTIFICATE", fileId: (await upload(tinyPdf(), "birth.pdf")).id },
      { type: "ADDRESS_PROOF", fileId: (await upload(tinyPdf(), "address.pdf")).id },
    ];
    application = {
      academicYearId: year.id, applyingClassId: year.classes[0].id,
      studentFirstName: "Testy", studentLastName: "Applicant", dob: "2019-04-12", gender: "FEMALE", nationality: "Indian",
      fatherName: "Ravi Applicant", primaryContactName: "Ravi Applicant", mobile, whatsappNumber: mobile, whatsappOptIn: true,
      email: "ravi.applicant@example.test", addressLine: "12 Lake View Road", city: "Hyderabad", state: "Telangana", pincode: "500001", consent: true,
    };
    const r = await visitor.post<{ applicationNo: string; status: string }>("/api/public/admissions", { application, documents: docs });
    expect(r.applicationNo).toMatch(/^ADM-\d{4}-\d{6}$/);
    expect(r.status).toBe("SUBMITTED");
    applicationNo = r.applicationNo;

    const a = await db.admission.findFirstOrThrow({ where: { applicationNo }, include: { documents: true, history: true } });
    expect(a.documents).toHaveLength(3);
    expect(a.history[0].toStatus).toBe("SUBMITTED");
  });

  it("queues a confirmation to the applicant (WhatsApp, opted in) and an in-app alert for admissions staff", async () => {
    const a = await db.admission.findFirstOrThrow({ where: { applicationNo } });
    const n = await db.notification.findMany({ where: { relatedType: "Admission", relatedId: a.id } });
    const confirmation = n.filter((x) => x.eventType === "ADMISSION_SUBMITTED");
    expect(confirmation).toHaveLength(1);
    expect(confirmation[0].channel).toBe("WHATSAPP");
    expect(confirmation[0].recipientAddress).toBe("91" + mobile);
    expect(confirmation[0].body).toContain(applicationNo);
    expect(n.some((x) => x.eventType === "ADMISSION_NEW_FOR_ADMIN" && x.channel === "IN_APP")).toBe(true);
  });

  it("can be tracked with application number + mobile, but not with a wrong mobile", async () => {
    const t = await visitor.post("/api/public/admissions/track", { applicationNo, mobile });
    expect(t.status).toBe("SUBMITTED");
    expect(t.studentName).toBe("Testy Applicant");
    await visitor.post("/api/public/admissions/track", { applicationNo, mobile: "9000000001" }, 404);
  });

  it("rejects a duplicate application for the same child", async () => {
    const docs = [
      { type: "PHOTO", fileId: (await upload(tinyPng(), "p.png")).id },
      { type: "BIRTH_CERTIFICATE", fileId: (await upload(tinyPdf(), "b.pdf")).id },
      { type: "ADDRESS_PROOF", fileId: (await upload(tinyPdf(), "a.pdf")).id },
    ];
    const res = await new Client().req("POST", "/api/public/admissions", { application, documents: docs });
    expect(res.status).toBe(409);
    expect((await res.json()).error.message).toContain(applicationNo);
  });

  it("rejects uploads whose content is not an allowed type, whatever the file name says", async () => {
    const fd = new FormData();
    fd.append("file", new Blob(["<script>alert(1)</script>"], { type: "application/pdf" }), "evil.pdf");
    await visitor.post("/api/public/uploads", fd, 400);
  });

  it("shows up for admissions staff", async () => {
    const admin = await login("reception");
    const list = await admin.get<{ items: { applicationNo: string }[] }>(`/api/admissions?q=${applicationNo}`);
    expect(list.items.map((i) => i.applicationNo)).toContain(applicationNo);
  });
});
