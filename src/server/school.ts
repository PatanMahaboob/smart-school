import { DateTime } from "luxon";
import { db } from "./db";
import { env } from "./env";
import { notFound } from "./errors";

export async function currentAcademicYear(schoolId: string) {
  const y = await db.academicYear.findFirst({ where: { schoolId, isCurrent: true } });
  if (!y) throw notFound("No current academic year is configured. Set one in Academics → Academic Years.");
  return y;
}

export async function schoolTz(schoolId: string) {
  const s = await db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { timezone: true } });
  return s.timezone;
}

/** Today's date (YYYY-MM-DD) in the school's timezone, as a UTC-midnight Date for @db.Date columns. */
export function todayInTz(tz: string) {
  return dateOnly(DateTime.now().setZone(tz).toISODate()!);
}

export function dateOnly(iso: string | Date) {
  const s = typeof iso === "string" ? iso.slice(0, 10) : iso.toISOString().slice(0, 10);
  return new Date(`${s}T00:00:00.000Z`);
}

/** Combine a calendar date and "HH:mm" in a timezone into an absolute instant. */
export function atLocalTime(date: Date, hhmm: string, tz: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return DateTime.fromISO(date.toISOString().slice(0, 10), { zone: tz }).set({ hour: h, minute: m }).toJSDate();
}

/** Resolve the school served on the public website: custom domain first, then the default slug. */
export async function resolvePublicSchool(host?: string | null) {
  if (host) {
    const byDomain = await db.school.findFirst({ where: { domain: host.split(":")[0], isActive: true, deletedAt: null } });
    if (byDomain) return byDomain;
  }
  const s = await db.school.findFirst({ where: { slug: env().DEFAULT_SCHOOL_SLUG, isActive: true, deletedAt: null } });
  if (!s) throw notFound("School not configured");
  return s;
}

export const money = (n: number | string | { toString(): string }) =>
  Number(n.toString()).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
