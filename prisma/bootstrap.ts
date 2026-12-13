/**
 * Production bootstrap (safe to re-run; never deletes anything):
 *   - permissions, the seven system roles and the default notification templates
 *   - the first Super Admin, if none exists yet
 * Usage: BOOTSTRAP_ADMIN_EMAIL=you@school.in npm run db:bootstrap
 * The generated one-time password is printed once; it must be changed at first sign-in.
 * Schools are then created from Dashboard → Settings → Schools.
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PERMISSIONS, ROLE_KEYS, ROLE_LABELS, DEFAULT_ROLE_PERMISSIONS, type PermissionKey } from "../src/lib/permissions";
import { DEFAULT_TEMPLATES } from "../src/server/notifications/templates";
import { hashPassword } from "../src/server/auth/password";

const db = new PrismaClient();

async function main() {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await db.permission.upsert({ where: { key }, update: { description }, create: { key, description } });
  }
  const perms = await db.permission.findMany();
  for (const key of ROLE_KEYS) {
    if (await db.role.findUnique({ where: { key } })) continue; // keep any permission changes made in the UI
    await db.role.create({
      data: {
        key, name: ROLE_LABELS[key],
        permissions: { create: DEFAULT_ROLE_PERMISSIONS[key].map((p: PermissionKey) => ({ permissionId: perms.find((x) => x.key === p)!.id })) },
      },
    });
    console.log(`created role ${key}`);
  }
  for (const t of DEFAULT_TEMPLATES) {
    for (const channel of ["WHATSAPP", "EMAIL", "IN_APP"] as const) {
      const exists = await db.notificationTemplate.findFirst({ where: { schoolId: null, eventType: t.eventType, channel } });
      if (exists) continue;
      await db.notificationTemplate.create({
        data: { schoolId: null, eventType: t.eventType, channel, providerTemplate: channel === "WHATSAPP" ? t.providerTemplate : null, subject: t.title, body: t.body, variables: t.variables },
      });
    }
  }

  const superRole = await db.role.findUniqueOrThrow({ where: { key: "SUPER_ADMIN" } });
  if (await db.userRole.findFirst({ where: { roleId: superRole.id } })) {
    console.log("A Super Admin already exists; nothing else to do.");
    return;
  }
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  if (!email) throw new Error("Set BOOTSTRAP_ADMIN_EMAIL to create the first Super Admin.");
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME ?? "superadmin";
  const password = randomBytes(12).toString("base64url") + "#9a";
  const u = await db.user.create({
    data: { username, email, name: process.env.BOOTSTRAP_ADMIN_NAME ?? "Super Admin", passwordHash: await hashPassword(password), mustChangePassword: true },
  });
  await db.userRole.create({ data: { userId: u.id, roleId: superRole.id, schoolId: null } });
  console.log(`\nSuper Admin created.\n  username: ${username}\n  one-time password: ${password}\nSign in, change the password and enable MFA (Profile & security).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
