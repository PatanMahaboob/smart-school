import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyCheckoutSignature, verifyWebhookSignature } from "@/server/payments/razorpay";
import { normalizePhone, verifyWhatsAppSignature } from "@/server/notifications/whatsapp";
import { gradeFor } from "@/server/services/exams";
import { admissionDedupeHash } from "@/server/services/admissions";
import { sniffType } from "@/server/storage";
import { render } from "@/server/notifications/templates";
import { pad } from "@/server/counters";

const hmac = (k: string, d: string) => createHmac("sha256", k).update(d).digest("hex");

describe("Razorpay signatures", () => {
  it("accepts the documented checkout signature order_id|payment_id", () => {
    expect(verifyCheckoutSignature("sec", "order_1", "pay_1", hmac("sec", "order_1|pay_1"))).toBe(true);
    expect(verifyCheckoutSignature("sec", "order_1", "pay_2", hmac("sec", "order_1|pay_1"))).toBe(false);
  });
  it("verifies webhooks over the raw body only", () => {
    const raw = '{"event":"payment.captured"}';
    expect(verifyWebhookSignature("w", raw, hmac("w", raw))).toBe(true);
    expect(verifyWebhookSignature("w", raw + " ", hmac("w", raw))).toBe(false);
    expect(verifyWebhookSignature("w", raw, null)).toBe(false);
    expect(verifyWebhookSignature("w", raw, "short")).toBe(false);
  });
});

describe("WhatsApp helpers", () => {
  it("normalises Indian numbers to E.164 digits", () => {
    expect(normalizePhone("98765 43210")).toBe("919876543210");
    expect(normalizePhone("+91-98765-43210")).toBe("919876543210");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });
  it("checks X-Hub-Signature-256", () => {
    const body = '{"object":"whatsapp_business_account"}';
    expect(verifyWhatsAppSignature("app", body, "sha256=" + hmac("app", body))).toBe(true);
    expect(verifyWhatsAppSignature("app", body, hmac("app", body))).toBe(false);
  });
});

describe("domain rules", () => {
  it("grades on the CBSE-style default scale", () => {
    expect(gradeFor(95).grade).toBe("A1");
    expect(gradeFor(81).grade).toBe("A2");
    expect(gradeFor(33).grade).toBe("D");
    expect(gradeFor(10).grade).toBe("E");
  });
  it("treats the same child (case/space/phone formatting aside) as a duplicate application", () => {
    const a = admissionDedupeHash({ studentFirstName: "Anu ", studentLastName: "Rao", dob: "2019-01-02", mobile: "+91 98765 43210", academicYearId: "y" });
    const b = admissionDedupeHash({ studentFirstName: "anu", studentLastName: "RAO", dob: "2019-01-02", mobile: "9876543210", academicYearId: "y" });
    const c = admissionDedupeHash({ studentFirstName: "anu", studentLastName: "RAO", dob: "2019-01-03", mobile: "9876543210", academicYearId: "y" });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
  it("detects file types from content, not names", () => {
    expect(sniffType(Buffer.from("%PDF-1.7"))?.mime).toBe("application/pdf");
    expect(sniffType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe("image/jpeg");
    expect(sniffType(Buffer.from("<html>"))).toBeNull();
  });
  it("renders templates and pads document numbers", () => {
    expect(render("Hi {{parentName}}, {{missing}}!", { parentName: "Ravi" })).toMatch(/^Hi Ravi, /);
    expect(`ADM-2026-${pad(125)}`).toBe("ADM-2026-000125");
  });
});
