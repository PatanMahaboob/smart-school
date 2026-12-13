import { db } from "../db";
import { audit } from "../audit";
import type { Ctx } from "../http";
import { assignRole, createActivationLink, uniqueUsername } from "./users";
import { DEFAULT_SCALE } from "./exams";

/** Super admin: provisions a new school (tenant) with settings, main branch, academic year and its first admin. */
export async function createSchool(
  ctx: Ctx,
  input: { name: string; slug: string; code: string; city?: string; admin: { name: string; email: string }; academicYear: { name: string; startDate: Date; endDate: Date } },
) {
  return db.$transaction(async (tx) => {
    const school = await tx.school.create({ data: { name: input.name, slug: input.slug, code: input.code, city: input.city } });
    await tx.schoolSettings.create({ data: { schoolId: school.id, gradingScale: DEFAULT_SCALE } });
    await tx.branch.create({ data: { schoolId: school.id, name: "Main campus", code: "MAIN", isMain: true } });
    await tx.academicYear.create({ data: { schoolId: school.id, ...input.academicYear, isCurrent: true } });
    const u = await tx.user.create({
      data: { schoolId: school.id, username: await uniqueUsername(tx, input.admin.email.split("@")[0]), email: input.admin.email.toLowerCase(), name: input.admin.name },
    });
    await assignRole(tx, u.id, "SCHOOL_ADMIN", school.id);
    const link = await createActivationLink(tx, u.id);
    for (const [name, type] of [["Tuition Fee", "TUITION"], ["Admission Fee", "ADMISSION"], ["Examination Fee", "EXAMINATION"], ["Transport Fee", "TRANSPORT"], ["Late Fee", "LATE_FEE"]] as const) {
      await tx.feeCategory.create({ data: { schoolId: school.id, name, type } });
    }
    await audit(ctx, "school.create", "School", school.id, { after: { name: input.name, code: input.code } }, tx);
    return { schoolId: school.id, adminActivationLink: link };
  });
}
