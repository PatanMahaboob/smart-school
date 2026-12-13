import { NextResponse } from "next/server";
import { db } from "../db";
import { env } from "../env";
import { createSession, SESSION_COOKIE } from "../auth/session";
import { hashPassword, passwordPolicyError, verifyPassword } from "../auth/password";
import { badRequest, AppError } from "../errors";
import { sha256, encrypt, decrypt, randomToken, base32Encode, verifyTotp } from "../crypto";
import { audit } from "../audit";
import { notify } from "../notifications/engine";
import { createActivationLink } from "./users";
import crypto from "node:crypto";

let dummyHash: Promise<string> | null = null;
const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;

export function sessionCookie(res: NextResponse, token: string, maxAge: number) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: env().NODE_ENV === "production", sameSite: "lax", path: "/", maxAge,
  });
  return res;
}

export async function login(identifier: string, password: string, meta: { ip: string; userAgent?: string }) {
  const id = identifier.trim().toLowerCase();
  const user = await db.user.findFirst({
    where: { OR: [{ username: id }, { email: id }], deletedAt: null },
    include: { roles: { include: { role: true } } },
  });
  // Uniform error + dummy hash work to avoid user enumeration via timing.
  const fail = new AppError(401, "INVALID_CREDENTIALS", "Invalid username or password");
  if (!user || !user.passwordHash) {
    dummyHash ??= hashPassword(randomToken(12));
    await verifyPassword(await dummyHash, password);
    throw fail;
  }
  if (!user.isActive) throw new AppError(403, "ACCOUNT_DISABLED", "This account has been disabled. Contact the school office.");
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(423, "LOCKED", `Too many failed attempts. Try again after ${user.lockedUntil.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}.`);
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    const fails = user.failedLogins + 1;
    await db.user.update({
      where: { id: user.id },
      data: { failedLogins: fails >= LOCK_AFTER ? 0 : fails, lockedUntil: fails >= LOCK_AFTER ? new Date(Date.now() + LOCK_MINUTES * 60e3) : null },
    });
    await audit({ schoolId: user.schoolId ?? "", user: { id: user.id } as never, ip: meta.ip }, "auth.login_failed", "User", user.id);
    throw fail;
  }
  const isSuper = user.roles.some((r) => r.role.key === "SUPER_ADMIN");
  const schoolId = user.schoolId ?? (isSuper ? (await db.school.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } }))?.id ?? null : null);
  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
  const s = await createSession(user.id, schoolId, { mfaPending: user.mfaEnabled, ...meta });
  await audit({ schoolId: schoolId ?? "", user: { id: user.id } as never, ip: meta.ip }, "auth.login", "User", user.id);
  const roles = user.roles.map((r) => r.role.key);
  return { ...s, mfaRequired: user.mfaEnabled, mustChangePassword: user.mustChangePassword, home: homeFor(roles) };
}

export function homeFor(roles: string[]) {
  if (roles.some((r) => ["SUPER_ADMIN", "SCHOOL_ADMIN", "RECEPTIONIST", "TEACHER", "ACCOUNTANT"].includes(r))) return "/dashboard";
  return "/portal";
}

export async function verifyMfa(sessionToken: string, code: string) {
  const s = await db.session.findUnique({ where: { tokenHash: sha256(sessionToken) }, include: { user: true } });
  if (!s || !s.mfaPending || s.expiresAt < new Date() || !s.user.mfaSecretEnc) throw new AppError(401, "UNAUTHORIZED", "Session expired, sign in again");
  if (!verifyTotp(decrypt(s.user.mfaSecretEnc), code)) throw badRequest("Invalid authentication code");
  await db.session.update({ where: { id: s.id }, data: { mfaPending: false } });
  const roles = await db.userRole.findMany({ where: { userId: s.userId }, include: { role: true } });
  return { home: homeFor(roles.map((r) => r.role.key)) };
}

export async function beginMfaSetup(userId: string) {
  const cur = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (cur.mfaEnabled) throw badRequest("Two-factor authentication is already on. Turn it off first to re-enrol.");
  const secret = base32Encode(crypto.randomBytes(20));
  const u = await db.user.update({ where: { id: userId }, data: { mfaSecretEnc: encrypt(secret), mfaEnabled: false } });
  const label = encodeURIComponent(`SmartSchool:${u.username}`);
  return { secret, otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=SmartSchool&digits=6&period=30` };
}

export async function enableMfa(userId: string, code: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!u.mfaSecretEnc || !verifyTotp(decrypt(u.mfaSecretEnc), code)) throw badRequest("Invalid code. Check your authenticator app's time.");
  await db.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
}

export async function disableMfa(userId: string, password: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!u.passwordHash || !(await verifyPassword(u.passwordHash, password))) throw badRequest("Password is incorrect");
  await db.user.update({ where: { id: userId }, data: { mfaEnabled: false, mfaSecretEnc: null } });
}

/** Consumes an activation / reset token and sets the password. */
export async function activate(token: string, password: string) {
  const err = passwordPolicyError(password);
  if (err) throw badRequest(err);
  const t = await db.userToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!t || t.usedAt || t.expiresAt < new Date()) throw badRequest("This link is invalid or has expired. Ask the school office for a new one.");
  await db.$transaction([
    db.user.update({ where: { id: t.userId }, data: { passwordHash: await hashPassword(password), mustChangePassword: false, failedLogins: 0, lockedUntil: null } }),
    db.userToken.update({ where: { id: t.id }, data: { usedAt: new Date() } }),
    db.session.deleteMany({ where: { userId: t.userId } }),
  ]);
  return { username: t.user.username };
}

export async function tokenInfo(token: string) {
  const t = await db.userToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { name: true, username: true } } } });
  if (!t || t.usedAt || t.expiresAt < new Date()) return null;
  return { name: t.user.name, username: t.user.username, type: t.type };
}

export async function changePassword(userId: string, current: string, next: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!u.passwordHash || !(await verifyPassword(u.passwordHash, current))) throw badRequest("Current password is incorrect");
  const err = passwordPolicyError(next);
  if (err) throw badRequest(err);
  await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next), mustChangePassword: false } });
}

/** Always responds the same way; sends a reset link by email if the account has one and SMTP is configured. */
export async function requestPasswordReset(identifier: string) {
  const id = identifier.trim().toLowerCase();
  const u = await db.user.findFirst({ where: { OR: [{ username: id }, { email: id }], isActive: true, deletedAt: null } });
  if (!u?.email || !u.schoolId) return;
  const link = await createActivationLink(db, u.id, "RESET_PASSWORD");
  await notify({
    schoolId: u.schoolId,
    eventType: "ACCOUNT_ACTIVATION",
    channels: ["EMAIL"],
    recipients: [{ name: u.name, email: u.email }],
    variables: { name: u.name, studentName: "", schoolName: "Smart School", admissionNo: "", link },
    dedupeKey: `reset:${u.id}:${randomToken(6)}`,
  });
}
