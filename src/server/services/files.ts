import { db } from "../db";
import { notFound } from "../errors";
import { hasPermission, type Ctx } from "../http";
import { guardianStudentIds, ownStudent, teacherSectionIds, currentEnrollment } from "../access";
import { signedFileUrl } from "../storage";

/**
 * Decides whether the signed-in user may download a private file, based on what references it.
 * Signed URLs are only minted after this check passes.
 */
export async function authorizeFile(ctx: Ctx, fileId: string) {
  const f = await db.fileObject.findFirst({ where: { id: fileId, schoolId: ctx.schoolId, deletedAt: null } });
  if (!f) throw notFound("File not found");
  if (f.isPublic || f.uploadedById === ctx.user.id) return f;

  if (hasPermission(ctx, ["admissions.read"]) && (await db.admissionDocument.findFirst({ where: { fileId } }))) return f;

  const ann = await db.announcement.findFirst({ where: { schoolId: ctx.schoolId, attachmentIds: { has: fileId }, status: "PUBLISHED" } });
  if (ann) return f; // published notices are visible to every signed-in member of the school

  const hw = await db.homework.findFirst({ where: { schoolId: ctx.schoolId, attachmentIds: { has: fileId } } });
  if (hw) {
    if (hasPermission(ctx, "academics.manage") || (await teacherSectionIds(ctx)).includes(hw.sectionId)) return f;
    const ids = hasPermission(ctx, "portal.parent") ? await guardianStudentIds(ctx) : [(await ownStudent(ctx))?.id].filter(Boolean) as string[];
    for (const sid of ids) if ((await currentEnrollment(sid, ctx.schoolId))?.sectionId === hw.sectionId) return f;
  }

  const sub = await db.homeworkSubmission.findFirst({ where: { attachmentIds: { has: fileId } }, include: { homework: true, student: true } });
  if (sub && sub.homework.schoolId === ctx.schoolId) {
    if (sub.student.userId === ctx.user.id) return f;
    if (hasPermission(ctx, "academics.manage") || (await teacherSectionIds(ctx)).includes(sub.homework.sectionId)) return f;
    if (hasPermission(ctx, "portal.parent") && (await guardianStudentIds(ctx)).includes(sub.studentId)) return f;
  }

  const photo = await db.student.findFirst({ where: { photoFileId: fileId, schoolId: ctx.schoolId } });
  if (photo) {
    if (hasPermission(ctx, ["students.read", "students.read.assigned"])) return f;
    if (photo.userId === ctx.user.id || (await guardianStudentIds(ctx)).includes(photo.id)) return f;
  }
  throw notFound("File not found");
}

export async function fileLink(ctx: Ctx, fileId: string) {
  const f = await authorizeFile(ctx, fileId);
  return { url: await signedFileUrl(f.id), name: f.originalName, mimeType: f.mimeType, size: f.size };
}
