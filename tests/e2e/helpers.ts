import { db } from "@/server/db";

export const BASE = process.env.APP_URL!;
export const PASSWORD = "Demo@2026school";
let ipSeq = 0;

/** A browser-like API client: keeps the session cookie and sends Origin like a same-site browser. */
export class Client {
  cookie = "";
  readonly ip = `10.77.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;

  async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { origin: BASE, "x-forwarded-for": this.ip, ...extra };
    if (this.cookie) headers.cookie = this.cookie;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
    const set = res.headers.getSetCookie().find((c) => c.startsWith("ss_session="));
    if (set) this.cookie = set.split(";")[0];
    return res;
  }

  async json<T = any>(method: string, path: string, body?: unknown, expectStatus = 200): Promise<T> {
    const res = await this.req(method, path, body);
    const text = await res.text();
    if (res.status !== expectStatus) throw new Error(`${method} ${path} → ${res.status} (expected ${expectStatus}): ${text.slice(0, 500)}`);
    return (text ? JSON.parse(text) : null) as T;
  }
  get = <T = any>(p: string, s?: number) => this.json<T>("GET", p, undefined, s);
  post = <T = any>(p: string, b?: unknown, s?: number) => this.json<T>("POST", p, b ?? {}, s);
}

export async function login(username: string) {
  const c = new Client();
  await c.post("/api/auth/login", { identifier: username, password: PASSWORD });
  if (!c.cookie) throw new Error(`No session cookie for ${username}`);
  return c;
}

export const school = () => db.school.findUniqueOrThrow({ where: { slug: process.env.DEFAULT_SCHOOL_SLUG ?? "greenvalley" } });

export async function parentChildren(username: string) {
  const u = await db.user.findUniqueOrThrow({ where: { username } });
  const p = await db.parent.findFirstOrThrow({ where: { userId: u.id }, include: { students: { include: { student: true } } } });
  return p.students.map((s) => s.student);
}

/** Minimal valid files (the server checks magic bytes, not names). */
export const tinyPdf = () => new Blob([Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n")], { type: "application/pdf" });
export const tinyPng = () =>
  new Blob([Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex")], { type: "image/png" });

export { db };
