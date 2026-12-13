import type { Tx } from "../db";
import { randomToken, sha256 } from "../crypto";
import { env } from "../env";
import type { RoleKey } from "@/lib/permissions";

export async function uniqueUsername(tx: Tx, base: string) {
  const clean = base.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40) || "user";
  let u = clean;
  for (let i = 2; await tx.user.findUnique({ where: { username: u } }); i++) u = `${clean}${i}`;
  return u;
}

export async function assignRole(tx: Tx, userId: string, role: RoleKey, schoolId: string | null) {
  const r = await tx.role.findUniqueOrThrow({ where: { key: role } });
  await tx.userRole.upsert({
    where: { userId_roleId_schoolId: { userId, roleId: r.id, schoolId: schoolId as string } },
    update: {},
    create: { userId, roleId: r.id, schoolId },
  });
}

/** One-time activation link (7 days). Only the hash is stored. */
export async function createActivationLink(tx: Tx, userId: string, type: "ACTIVATE" | "RESET_PASSWORD" = "ACTIVATE") {
  const token = randomToken(32);
  await tx.userToken.create({
    data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + (type === "ACTIVATE" ? 7 * 864e5 : 3600e3)) },
  });
  return `${env().APP_URL}/activate/${token}`;
}
