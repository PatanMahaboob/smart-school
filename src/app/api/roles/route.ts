import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { PERMISSIONS } from "@/lib/permissions";
import { badRequest } from "@/server/errors";
import { audit } from "@/server/audit";

export const GET = route({ auth: "roles.manage", allowNoSchool: true }, async () => {
  const roles = await db.role.findMany({ include: { permissions: { include: { permission: true } } }, orderBy: { name: "asc" } });
  return { permissions: PERMISSIONS, roles: roles.map((r) => ({ id: r.id, key: r.key, name: r.name, permissions: r.permissions.map((p) => p.permission.key) })) };
});

export const PUT = route(
  { auth: "roles.manage", allowNoSchool: true, body: z.object({ roleKey: z.string(), permissions: z.array(z.string()) }) },
  async ({ ctx, body }) => {
    if (body.roleKey === "SUPER_ADMIN") throw badRequest("Super administrator permissions cannot be reduced");
    if (body.permissions.some((p) => !(p in PERMISSIONS))) throw badRequest("Unknown permission");
    const role = await db.role.findUniqueOrThrow({ where: { key: body.roleKey } });
    const perms = await db.permission.findMany({ where: { key: { in: body.permissions } } });
    await db.$transaction([
      db.rolePermission.deleteMany({ where: { roleId: role.id } }),
      db.rolePermission.createMany({ data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })) }),
    ]);
    await audit(ctx, "role.permissions", "Role", role.id, { after: body });
    return { ok: true };
  },
);
