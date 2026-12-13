import { AdmissionStatus, Prisma } from "@prisma/client";
import { db } from "../db";
import { sha256 } from "../crypto";
import { nextCounter, pad } from "../counters";
import { badRequest, conflict, notFound } from "../errors";
import { env } from "../env";
import { notify } from "../notifications/engine";
import { audit } from "../audit";
import type { Ctx } from "../http";
import { admissionSchema, ADMISSION_DOC_TYPES, type AdmissionInput } from "@/lib/schemas";
import { assignRole, createActivationLink, uniqueUsername } from "./users";
import { normalizePhone } from "../notifications/whatsapp";

const norm = (s?: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
export const digits = (p: string) => p.replace(/\D/g, "").slice(-10);

export function admissionDedupeHash(i: Pick<AdmissionInput, "studentFirstName" | "studentLastName" | "dob" | "mobile" | "academicYearId">) {
  return sha256([norm(i.studentFirstName), norm(i.studentLastName), i.dob, digits(i.mobile), i.academicYearId].join("|"));
}

/**
 * Public submission. `documents` are FileObject ids already validated & stored by the upload step.
 */
export async function submitAdmission(
  schoolId: string,
  raw: unknown,
  documents: { type: keyof typeof ADMISSION_DOC_TYPES; fileId: string }[],
  ip?: string,
) {
  const input = admissionSchema.parse(raw);
  const missing = Object.entries(ADMISSION_DOC_TYPES)
    .filter(([k, v]) => v.required && !documents.some((d) => d.type === k))
    .map(([, v]) => v.label);
  if (missing.length) throw badRequest(`Required documents missing: ${missing.join(", ")}`);

  const year = await db.academicYear.findFirst({ where: { id: input.academicYearId, schoolId } });
  const cls = await db.class.findFirst({ where: { id: input.applyingClassId, academicYearId: input.academicYearId, schoolId, deletedAt: null } });
  if (!year || !cls) throw badRequest("Invalid academic year or class");
  if (year.endDate < new Date()) throw badRequest("Admissions for this academic year are closed");
  const files = await db.fileObject.count({ where: { id: { in: documents.map((d) => d.fileId) }, schoolId } });
  if (files !== documents.length) throw badRequest("Invalid document reference");

  const dedupeHash = admissionDedupeHash(input);
  const dup = await db.admission.findUnique({ where: { schoolId_dedupeHash: { schoolId, dedupeHash } } });
  if (dup && dup.status !== "WITHDRAWN" && dup.status !== "REJECTED") {
    throw conflict(`An application for this student already exists (${dup.applicationNo}). Use Track Application to check its status.`);
  }

  const startYear = year.startDate.getUTCFullYear();
  const school = await db.school.findUniqueOrThrow({ where: { id: schoolId } });

  const admission = await db.$transaction(async (tx) => {
    if (dup) await tx.admission.update({ where: { id: dup.id }, data: { dedupeHash: `${dup.dedupeHash}:${dup.id}` } });
    const seq = await nextCounter(tx, schoolId, `ADM-${startYear}`);
    const { consent: _c, ...data } = input;
    void _c;
    return tx.admission.create({
      data: {
        ...data,
        schoolId,
        dob: new Date(input.dob),
        applicationNo: `ADM-${startYear}-${pad(seq)}`,
        dedupeHash,
        submittedIp: ip,
        documents: { create: documents.map((d) => ({ type: d.type, fileId: d.fileId })) },
        history: { create: { toStatus: "SUBMITTED", note: "Application submitted online" } },
      },
    });
  });

  const studentName = `${admission.studentFirstName} ${admission.studentLastName}`;
  await notify({
    schoolId,
    eventType: "ADMISSION_SUBMITTED",
    recipients: [{ name: admission.primaryContactName, phone: admission.whatsappNumber ?? admission.mobile, email: admission.email, whatsappOptIn: admission.whatsappOptIn }],
    variables: {
      parentName: admission.primaryContactName, studentName, schoolName: school.name, applicationNo: admission.applicationNo,
      trackUrl: `${env().APP_URL}/admissions/track?no=${admission.applicationNo}`,
    },
    relatedType: "Admission",
    relatedId: admission.id,
    dedupeKey: `admission-submitted:${admission.id}`,
  });
  // In-app alert for every admissions officer of the school.
  const officers = await db.user.findMany({
    where: {
      isActive: true,
      roles: { some: { schoolId, role: { permissions: { some: { permission: { key: "admissions.manage" } } } } } },
    },
    select: { id: true, name: true },
  });
  await notify({
    schoolId,
    eventType: "ADMISSION_NEW_FOR_ADMIN",
    recipients: officers.map((o) => ({ userId: o.id, name: o.name })),
    channels: ["IN_APP"],
    variables: { applicationNo: admission.applicationNo, studentName, className: cls.name },
    relatedType: "Admission",
    relatedId: admission.id,
    dedupeKey: `admission-admin:${admission.id}`,
  });
  return admission;
}

/** Public tracking: requires the application number AND the registered mobile number. */
export async function trackAdmission(schoolId: string, applicationNo: string, mobile: string) {
  const a = await db.admission.findFirst({
    where: { schoolId, applicationNo: applicationNo.trim().toUpperCase(), deletedAt: null },
    include: { history: { orderBy: { createdAt: "asc" } }, documents: { select: { type: true, status: true, note: true } } },
  });
  if (!a || digits(a.mobile) !== digits(mobile)) throw notFound("No application matches these details");
  const cls = await db.class.findUnique({ where: { id: a.applyingClassId } });
  return {
    applicationNo: a.applicationNo,
    studentName: `${a.studentFirstName} ${a.studentLastName}`,
    className: cls?.name,
    status: a.status,
    submittedAt: a.createdAt,
    note: a.status === "DOCUMENTS_REQUESTED" || a.status === "REJECTED" ? a.reviewNote : null,
    history: a.history.map((h) => ({ status: h.toStatus, note: h.note, at: h.createdAt })),
    documents: a.documents,
  };
}

const TRANSITIONS: Record<AdmissionStatus, AdmissionStatus[]> = {
  SUBMITTED: ["UNDER_REVIEW", "DOCUMENTS_REQUESTED", "APPROVED", "REJECTED"],
  UNDER_REVIEW: ["DOCUMENTS_REQUESTED", "APPROVED", "REJECTED"],
  DOCUMENTS_REQUESTED: ["UNDER_REVIEW", "APPROVED", "REJECTED"],
  APPROVED: ["ENROLLED", "REJECTED"],
  REJECTED: [],
  ENROLLED: [],
  WITHDRAWN: [],
};

export const STATUS_LABEL: Record<AdmissionStatus, string> = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  DOCUMENTS_REQUESTED: "Documents requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  ENROLLED: "Enrolled",
  WITHDRAWN: "Withdrawn",
};

export async function listAdmissions(
  ctx: Ctx,
  f: { status?: AdmissionStatus; q?: string; classId?: string; academicYearId?: string; from?: Date; to?: Date; skip?: number; take?: number },
) {
  const where: Prisma.AdmissionWhereInput = {
    schoolId: ctx.schoolId,
    deletedAt: null,
    status: f.status,
    applyingClassId: f.classId,
    academicYearId: f.academicYearId,
    createdAt: f.from || f.to ? { gte: f.from, lte: f.to } : undefined,
    OR: f.q
      ? [
          { applicationNo: { contains: f.q, mode: "insensitive" } },
          { studentFirstName: { contains: f.q, mode: "insensitive" } },
          { studentLastName: { contains: f.q, mode: "insensitive" } },
          { mobile: { contains: f.q } },
        ]
      : undefined,
  };
  const [items, total, counts] = await Promise.all([
    db.admission.findMany({ where, orderBy: { createdAt: "desc" }, skip: f.skip, take: f.take }),
    db.admission.count({ where }),
    db.admission.groupBy({ by: ["status"], where: { schoolId: ctx.schoolId, deletedAt: null }, _count: true }),
  ]);
  const classes = await db.class.findMany({ where: { id: { in: [...new Set(items.map((i) => i.applyingClassId))] } } });
  const cn = new Map(classes.map((c) => [c.id, c.name]));
  return {
    items: items.map((i) => ({ ...i, className: cn.get(i.applyingClassId) })),
    total,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
  };
}

export async function getAdmission(ctx: Ctx, id: string) {
  const a = await db.admission.findFirst({
    where: { id, schoolId: ctx.schoolId, deletedAt: null },
    include: { documents: { include: { file: true } }, history: { orderBy: { createdAt: "asc" } } },
  });
  if (!a) throw notFound("Application not found");
  const cls = await db.class.findUnique({ where: { id: a.applyingClassId }, include: { sections: { where: { deletedAt: null } } } });
  return { ...a, applyingClass: cls };
}

export async function changeAdmissionStatus(ctx: Ctx, id: string, to: AdmissionStatus, note?: string) {
  const a = await db.admission.findFirst({ where: { id, schoolId: ctx.schoolId, deletedAt: null } });
  if (!a) throw notFound("Application not found");
  if (to === "ENROLLED") throw badRequest("Use 'Enrol student' to convert an approved application");
  if (!TRANSITIONS[a.status].includes(to)) throw badRequest(`Cannot move from ${STATUS_LABEL[a.status]} to ${STATUS_LABEL[to]}`);
  if ((to === "DOCUMENTS_REQUESTED" || to === "REJECTED") && !note) throw badRequest("Please add a note explaining this to the parent");

  const updated = await db.$transaction(async (tx) => {
    const u = await tx.admission.update({ where: { id }, data: { status: to, reviewNote: note ?? a.reviewNote, reviewedById: ctx.user.id } });
    await tx.admissionHistory.create({ data: { admissionId: id, fromStatus: a.status, toStatus: to, note, actorId: ctx.user.id } });
    await audit(ctx, "admission.status", "Admission", id, { before: { status: a.status }, after: { status: to, note } }, tx);
    return u;
  });

  if (to !== "UNDER_REVIEW") {
    await notify({
      schoolId: ctx.schoolId,
      eventType: "ADMISSION_STATUS",
      recipients: [{ name: a.primaryContactName, phone: a.whatsappNumber ?? a.mobile, email: a.email, whatsappOptIn: a.whatsappOptIn }],
      variables: {
        parentName: a.primaryContactName, applicationNo: a.applicationNo, studentName: `${a.studentFirstName} ${a.studentLastName}`,
        status: STATUS_LABEL[to], note: note ?? "",
      },
      relatedType: "Admission",
      relatedId: id,
      dedupeKey: `admission-status:${id}:${to}:${Date.now()}`,
    });
  }
  return updated;
}

export async function setDocumentStatus(ctx: Ctx, admissionId: string, docId: string, status: "VERIFIED" | "REJECTED", note?: string) {
  const d = await db.admissionDocument.findFirst({ where: { id: docId, admissionId, admission: { schoolId: ctx.schoolId } } });
  if (!d) throw notFound();
  await audit(ctx, "admission.document", "AdmissionDocument", docId, { before: { status: d.status }, after: { status, note } });
  return db.admissionDocument.update({ where: { id: docId }, data: { status, note } });
}

/**
 * Converts an APPROVED application into Student + Parent (+ portal accounts) + enrollment.
 * Reuses an existing parent with the same mobile (siblings → one parent account, many children).
 */
export async function enrollAdmission(ctx: Ctx, id: string, sectionId: string) {
  const a = await db.admission.findFirst({ where: { id, schoolId: ctx.schoolId, deletedAt: null }, include: { documents: true } });
  if (!a) throw notFound("Application not found");
  if (a.status !== "APPROVED") throw badRequest("Only approved applications can be enrolled");
  const section = await db.section.findFirst({ where: { id: sectionId, classId: a.applyingClassId, deletedAt: null } });
  if (!section) throw badRequest("Section does not belong to the applied class");
  const count = await db.studentEnrollment.count({ where: { sectionId } });
  if (count >= section.capacity) throw conflict("Section is at full capacity");
  const school = await db.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });
  const year = await db.academicYear.findUniqueOrThrow({ where: { id: a.academicYearId } });

  const result = await db.$transaction(async (tx) => {
    const seq = await nextCounter(tx, ctx.schoolId, `STU-${year.startDate.getUTCFullYear()}`);
    const admissionNo = `${school.code}${year.startDate.getUTCFullYear()}${pad(seq, 4)}`;
    const photo = a.documents.find((d) => d.type === "PHOTO");

    const studentUser = await tx.user.create({
      data: { schoolId: ctx.schoolId, username: await uniqueUsername(tx, admissionNo), name: `${a.studentFirstName} ${a.studentLastName}` },
    });
    await assignRole(tx, studentUser.id, "STUDENT", ctx.schoolId);

    const student = await tx.student.create({
      data: {
        schoolId: ctx.schoolId, userId: studentUser.id, admissionNo, firstName: a.studentFirstName, lastName: a.studentLastName,
        dob: a.dob, gender: a.gender, bloodGroup: a.bloodGroup, nationality: a.nationality,
        address: `${a.addressLine}, ${a.city}, ${a.state} ${a.pincode}`, photoFileId: photo?.fileId, admissionId: a.id,
      },
    });
    const maxRoll = await tx.studentEnrollment.aggregate({ where: { sectionId }, _max: { rollNo: true } });
    await tx.studentEnrollment.create({
      data: { schoolId: ctx.schoolId, studentId: student.id, academicYearId: a.academicYearId, sectionId, rollNo: (maxRoll._max.rollNo ?? 0) + 1 },
    });

    const phone = digits(a.mobile);
    let parent = await tx.parent.findUnique({ where: { schoolId_phone: { schoolId: ctx.schoolId, phone } } });
    let activationLink: string | null = null;
    if (!parent) {
      const emailTaken = a.email ? await tx.user.findUnique({ where: { email: a.email.toLowerCase() } }) : null;
      const pu = await tx.user.create({
        data: {
          schoolId: ctx.schoolId, username: await uniqueUsername(tx, phone), name: a.primaryContactName,
          email: emailTaken ? null : a.email?.toLowerCase(), phone,
        },
      });
      await assignRole(tx, pu.id, "PARENT", ctx.schoolId);
      parent = await tx.parent.create({
        data: {
          schoolId: ctx.schoolId, userId: pu.id, name: a.primaryContactName,
          occupation: a.fatherName === a.primaryContactName ? a.fatherOccupation : a.motherName === a.primaryContactName ? a.motherOccupation : null,
          phone, whatsappNumber: a.whatsappNumber ? digits(a.whatsappNumber) : phone, email: a.email,
          address: `${a.addressLine}, ${a.city}`, whatsappOptIn: a.whatsappOptIn, optInAt: a.whatsappOptIn ? a.createdAt : null,
        },
      });
      activationLink = await createActivationLink(tx, pu.id);
    }
    const relation = a.fatherName === a.primaryContactName ? "FATHER" : a.motherName === a.primaryContactName ? "MOTHER" : "GUARDIAN";
    await tx.studentParent.create({ data: { studentId: student.id, parentId: parent.id, relation, isPrimary: true } });

    await tx.admission.update({ where: { id }, data: { status: "ENROLLED", studentId: student.id } });
    await tx.admissionHistory.create({
      data: { admissionId: id, fromStatus: "APPROVED", toStatus: "ENROLLED", note: `Enrolled as ${admissionNo}`, actorId: ctx.user.id },
    });
    await audit(ctx, "admission.enroll", "Student", student.id, { after: { admissionNo, sectionId, parentId: parent.id } }, tx);
    return { student, parent, activationLink };
  });

  if (result.activationLink) {
    await notify({
      schoolId: ctx.schoolId,
      eventType: "ACCOUNT_ACTIVATION",
      recipients: [{ name: result.parent.name, phone: normalizePhone(result.parent.whatsappNumber), email: result.parent.email, whatsappOptIn: result.parent.whatsappOptIn }],
      variables: {
        name: result.parent.name, studentName: `${result.student.firstName} ${result.student.lastName}`, schoolName: school.name,
        admissionNo: result.student.admissionNo, link: result.activationLink,
      },
      relatedType: "Student",
      relatedId: result.student.id,
      dedupeKey: `activation:${result.parent.id}`,
      channels: ["WHATSAPP", "EMAIL"],
    });
  }
  // The activation link is also returned to the enrolling staff member so it can be handed over
  // in person if messaging is not configured.
  return { studentId: result.student.id, admissionNo: result.student.admissionNo, parentAccountCreated: !!result.activationLink, activationLink: result.activationLink };
}
