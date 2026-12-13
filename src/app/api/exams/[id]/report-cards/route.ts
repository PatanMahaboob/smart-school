import { route } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";

export const GET = route({ auth: ["exams.approve", "results.read"] }, async ({ ctx, params }) => {
  const e = await db.examination.findFirst({ where: { id: params.id, schoolId: ctx.schoolId } });
  if (!e) throw notFound();
  const cards = await db.reportCard.findMany({ where: { examinationId: e.id }, include: { student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } } }, orderBy: [{ rank: "asc" }] });
  const sections = await db.section.findMany({ where: { id: { in: cards.map((c) => c.sectionId) } } });
  return cards.map((c) => ({ ...c, sectionName: sections.find((s) => s.id === c.sectionId)?.name }));
});
