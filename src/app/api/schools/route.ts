import { z } from "zod";
import { route } from "@/server/http";
import { db } from "@/server/db";
import { createSchool } from "@/server/services/schools";

export const GET = route({ auth: "school.manage", allowNoSchool: true }, async () => {
  const schools = await db.school.findMany({ where: { deletedAt: null }, include: { branches: { where: { deletedAt: null } } }, orderBy: { createdAt: "asc" } });
  const counts = await db.student.groupBy({ by: ["schoolId"], where: { deletedAt: null, status: "ACTIVE" }, _count: true });
  return schools.map((s) => ({ ...s, students: counts.find((c) => c.schoolId === s.id)?._count ?? 0 }));
});

export const POST = route(
  {
    auth: "school.manage", allowNoSchool: true,
    body: z.object({
      name: z.string().trim().min(3).max(120), slug: z.string().regex(/^[a-z0-9-]{3,40}$/), code: z.string().regex(/^[A-Z]{2,6}$/),
      city: z.string().max(60).optional(), admin: z.object({ name: z.string().min(2).max(80), email: z.string().email() }),
      academicYear: z.object({ name: z.string().regex(/^\d{4}-\d{2}$/), startDate: z.coerce.date(), endDate: z.coerce.date() }),
    }),
  },
  async ({ ctx, body }) => createSchool(ctx, body),
);
