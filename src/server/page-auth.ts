import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolveSession, SESSION_COOKIE } from "./auth/session";
import { db } from "./db";
import { resolvePublicSchool } from "./school";
import { publicSite } from "./services/cms";
import type { PermissionKey } from "@/lib/permissions";

export const getAuth = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const a = await resolveSession(token);
  return a && !a.mfaPending ? a : null;
});

/** For protected layouts/pages: redirects to login when signed out or lacking permission. */
export async function requirePageAuth(opts: { any?: PermissionKey[]; area?: "staff" | "portal" } = {}) {
  const a = await getAuth();
  if (!a) redirect("/login");
  const isPortal = a.permissions.has("portal.parent") || a.permissions.has("portal.student");
  if (opts.area === "staff" && isPortal && ![...a.permissions].some((p) => !p.startsWith("portal."))) redirect("/portal");
  if (opts.area === "portal" && !isPortal) redirect("/dashboard");
  if (opts.any && !opts.any.some((p) => a.permissions.has(p))) redirect("/dashboard?denied=1");
  const school = a.schoolId ? await db.school.findUnique({ where: { id: a.schoolId }, select: { id: true, name: true, logoFileId: true } }) : null;
  return { ...a, school, permissionList: [...a.permissions] };
}

export const getSite = cache(async () => {
  const host = (await headers()).get("host");
  const school = await resolvePublicSchool(host);
  return publicSite(school.id);
});
