import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";

export const PATCH = route(
  { auth: "enquiries.manage", body: z.object({ status: z.enum(["NEW", "CONTACTED", "CLOSED"]), notes: z.string().max(1000).optional() }) },
  async ({ ctx, params, body }) => {
    const r = await db.enquiry.updateMany({ where: { id: params.id, schoolId: ctx.schoolId }, data: { ...body, handledById: ctx.user.id } });
    if (!r.count) throw notFound();
    return { ok: true };
  },
);
