import { db } from "../db";
import { randomToken, sha256 } from "../crypto";
import type { PermissionKey, RoleKey } from "@/lib/permissions";

export const SESSION_COOKIE = "ss_session";
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;

export interface SessionUser {
  id: string;
  name: string;
  username: string;
  email: string | null;
}

export interface AuthContext {
  sessionId: string;
  user: SessionUser;
  schoolId: string | null;
  roles: RoleKey[];
  permissions: Set<PermissionKey>;
  mfaPending: boolean;
}

export async function createSession(userId: string, schoolId: string | null, opts: { mfaPending: boolean; ip?: string; userAgent?: string }) {
  const token = randomToken(32);
  await db.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      schoolId,
      mfaPending: opts.mfaPending,
      ip: opts.ip,
      userAgent: opts.userAgent?.slice(0, 300),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return { token, maxAge: SESSION_TTL_MS / 1000 };
}

export async function destroySession(token: string) {
  await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
}

/** Resolves a session token to user, active school, roles and the union of permissions for that school. */
export async function resolveSession(token: string | undefined | null): Promise<AuthContext | null> {
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date() || !session.user.isActive || session.user.deletedAt) return null;

  const userRoles = await db.userRole.findMany({
    where: { userId: session.userId },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });
  const isSuper = userRoles.some((ur) => ur.role.key === "SUPER_ADMIN");
  // Roles apply only to the session's active school (super admin applies everywhere).
  const active = userRoles.filter((ur) => ur.role.key === "SUPER_ADMIN" || ur.schoolId === session.schoolId);
  const permissions = new Set<PermissionKey>();
  for (const ur of active) for (const rp of ur.role.permissions) permissions.add(rp.permission.key as PermissionKey);

  // Sliding expiry, at most once per 10 minutes.
  if (Date.now() - session.lastSeenAt.getTime() > 10 * 60 * 1000) {
    await db.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
    });
  }

  return {
    sessionId: session.id,
    user: { id: session.user.id, name: session.user.name, username: session.user.username, email: session.user.email },
    schoolId: session.schoolId ?? (isSuper ? null : session.user.schoolId),
    roles: active.map((r) => r.role.key as RoleKey),
    permissions,
    mfaPending: session.mfaPending,
  };
}
