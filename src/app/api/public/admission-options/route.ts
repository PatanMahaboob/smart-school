import { route } from "@/server/http";
import { db } from "@/server/db";
import { resolvePublicSchool } from "@/server/school";

export const GET = route({ auth: "public" }, async ({ req }) => {
  const school = await resolvePublicSchool(req.headers.get("host"));
  const years = await db.academicYear.findMany({
    where: { schoolId: school.id, endDate: { gte: new Date() } },
    orderBy: { startDate: "asc" },
    include: { classes: { where: { deletedAt: null }, orderBy: { numericLevel: "asc" }, select: { id: true, name: true } } },
  });
  return { school: { name: school.name }, years: years.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent, classes: y.classes })) };
});
