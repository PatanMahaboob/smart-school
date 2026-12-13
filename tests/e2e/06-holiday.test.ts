import { describe, expect, it, beforeAll } from "vitest";
import { processNotification } from "@/server/notifications/engine";
import { Client, db, login, parentChildren } from "./helpers";

/** Mandatory #6: a holiday announcement appears on the website, in the parent portal and as notifications. */
describe("holiday announcement", () => {
  let admin: Client;
  let parent: Client;
  let id: string;
  const title = `Holiday E2E ${Date.now() % 1_000_000}: school closed for Sankranti`;

  beforeAll(async () => {
    admin = await login("admin");
    parent = await login("parent");
  });

  it("is published by the school admin", async () => {
    const a = await admin.post("/api/announcements", {
      type: "HOLIDAY", title, body: "The school will remain closed on account of Sankranti. Classes resume the next working day.",
      audience: "ALL", eventDate: "2027-01-14", eventEndDate: "2027-01-15", showOnWebsite: true, notifyParents: true, action: "publish",
    });
    id = a.id;
    expect(a.status).toBe("PUBLISHED");
    expect(a.publishedAt).toBeTruthy();
  });

  it("appears on the public website (announcements page)", async () => {
    const html = await (await fetch(`${process.env.APP_URL}/announcements`)).text();
    expect(html).toContain(title);
    expect(html).toContain(id);
  });

  it("appears in the parent portal for each child", async () => {
    for (const kid of await parentChildren("parent")) {
      const o = await parent.get(`/api/portal/students/${kid.id}/overview`);
      expect(o.announcements.map((a: { id: string }) => a.id)).toContain(id);
    }
  });

  it("creates one holiday notification per parent contact and channel, with the dates", async () => {
    const n = await db.notification.findMany({ where: { relatedType: "Announcement", relatedId: id } });
    expect(n.length).toBeGreaterThan(0);
    expect(n.every((x) => x.eventType === "HOLIDAY")).toBe(true);
    const keys = n.map((x) => x.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(n.find((x) => x.channel !== "IN_APP")?.body ?? n[0].body).toMatch(/14 Jan 2027/);

    const parentUser = await db.user.findUniqueOrThrow({ where: { username: "parent" } });
    expect(n.filter((x) => x.recipientUserId === parentUser.id && x.channel === "IN_APP")).toHaveLength(1);
  });

  it("lands in the parent's in-app inbox once the dispatcher runs; external channels are not faked", async () => {
    // The manual "Run dispatcher now" endpoint works (it processes the oldest 200 due messages, which in
    // the seeded database are demo backlog) ...
    const run = await admin.post<Record<string, number>>("/api/notifications/dispatch");
    expect(Object.values(run).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    // ... and this announcement's messages are processed by the same per-message function the worker runs.
    // (A WhatsApp NOT_CONFIGURED result creates an email fallback, hence the second round.)
    for (let round = 0; round < 3; round++) {
      const due = await db.notification.findMany({ where: { relatedId: id, status: "PENDING" } });
      if (!due.length) break;
      for (const n of due) await processNotification(n.id);
    }
    const inbox = await parent.get<{ items: { title: string }[] }>("/api/me/inbox");
    expect(inbox.items.some((i) => i.title.includes(title))).toBe(true);
    const external = await db.notification.findMany({ where: { relatedId: id, channel: { in: ["WHATSAPP", "EMAIL"] } } });
    for (const x of external) {
      expect(x.status).not.toBe("SENT"); // no WhatsApp/SMTP credentials in the test environment
      expect(["NOT_CONFIGURED", "SKIPPED"]).toContain(x.status);
    }
  });

  it("is withdrawn everywhere when cancelled", async () => {
    await admin.post(`/api/announcements/${id}/cancel`);
    const html = await (await fetch(`${process.env.APP_URL}/announcements`)).text();
    expect(html).not.toContain(title);
  });
});
