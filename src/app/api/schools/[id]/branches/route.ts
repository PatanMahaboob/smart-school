import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { audit } from "@/server/audit";

export const POST = route(
  { auth: "school.manage", allowNoSchool: true, body: z.object({ name: z.string().trim().min(2).max(80), code: z.string().regex(/^[A-Z0-9]{2,8}$/), address: z.string().max(250).optional(), phone: z.string().max(20).optional() }) },
  async ({ ctx, params, body }) => {
    const s = await db.school.findFirst({ where: { id: params.id, deletedAt: null } });
    if (!s) throw notFound();
    const b = await db.branch.create({ data: { ...body, schoolId: s.id } });
    await audit(ctx, "branch.create", "Branch", b.id, { after: body });
    return b;
  },
);
