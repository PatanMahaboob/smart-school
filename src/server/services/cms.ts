import { Prisma } from "@prisma/client";
import { db } from "../db";
import { notFound, badRequest } from "../errors";
import { audit } from "../audit";
import type { Ctx } from "../http";

export const SITE_BLOCKS = {
  hero: "Homepage hero banner",
  welcome: "Welcome message",
  principal: "Principal's message",
  vision: "Vision",
  mission: "Mission",
  about: "About Us page",
  academics: "Academic programs (list)",
  facilities: "Facilities: labs, library, sports, transport (list)",
  achievements: "Achievements (list)",
  admissions: "Admissions information",
  infrastructure: "Infrastructure page",
  contact: "Contact details",
} as const;
export type BlockKey = keyof typeof SITE_BLOCKS;

export async function siteBlocks(schoolId: string) {
  const rows = await db.siteBlock.findMany({ where: { schoolId } });
  return Object.fromEntries(rows.map((r) => [r.key, r])) as Partial<Record<BlockKey, (typeof rows)[number]>>;
}

export async function saveBlock(
  ctx: Ctx,
  key: BlockKey,
  input: { title?: string | null; subtitle?: string | null; body?: string | null; imageFileId?: string | null; items?: { title: string; text?: string; icon?: string }[] | null },
) {
  if (!(key in SITE_BLOCKS)) throw badRequest("Unknown block");
  if (input.imageFileId) {
    const f = await db.fileObject.findFirst({ where: { id: input.imageFileId, schoolId: ctx.schoolId, isPublic: true } });
    if (!f) throw badRequest("Image must be uploaded as a public website image");
  }
  const data = { ...input, items: input.items === null ? Prisma.DbNull : input.items, updatedById: ctx.user.id };
  const r = await db.siteBlock.upsert({ where: { schoolId_key: { schoolId: ctx.schoolId, key } }, update: data, create: { ...data, schoolId: ctx.schoolId, key } });
  await audit(ctx, "cms.block", "SiteBlock", r.id, { after: { key } });
  return r;
}

export async function addGalleryImage(ctx: Ctx, input: { fileId: string; caption?: string; album?: string }) {
  const f = await db.fileObject.findFirst({ where: { id: input.fileId, schoolId: ctx.schoolId, isPublic: true } });
  if (!f || !f.mimeType.startsWith("image/")) throw badRequest("Upload an image first");
  return db.galleryImage.create({ data: { schoolId: ctx.schoolId, fileId: input.fileId, caption: input.caption, album: input.album || "General" } });
}

export async function deleteGalleryImage(ctx: Ctx, id: string) {
  const g = await db.galleryImage.findFirst({ where: { id, schoolId: ctx.schoolId } });
  if (!g) throw notFound();
  return db.galleryImage.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function saveEvent(ctx: Ctx, input: { title: string; description: string; startsAt: Date; endsAt?: Date | null; location?: string; imageFileId?: string | null; isPublic: boolean }, id?: string) {
  if (id) {
    const e = await db.event.findFirst({ where: { id, schoolId: ctx.schoolId } });
    if (!e) throw notFound();
    return db.event.update({ where: { id }, data: input });
  }
  return db.event.create({ data: { ...input, schoolId: ctx.schoolId } });
}

export async function deleteEvent(ctx: Ctx, id: string) {
  const e = await db.event.findFirst({ where: { id, schoolId: ctx.schoolId } });
  if (!e) throw notFound();
  return db.event.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function saveTestimonial(ctx: Ctx, input: { author: string; role: string; quote: string; isPublished: boolean }, id?: string) {
  if (id) {
    const t = await db.testimonial.findFirst({ where: { id, schoolId: ctx.schoolId } });
    if (!t) throw notFound();
    return db.testimonial.update({ where: { id }, data: input });
  }
  return db.testimonial.create({ data: { ...input, schoolId: ctx.schoolId } });
}

export async function deleteTestimonial(ctx: Ctx, id: string) {
  const r = await db.testimonial.deleteMany({ where: { id, schoolId: ctx.schoolId } });
  if (!r.count) throw notFound();
}

/** Everything the public website needs in one query batch. */
export async function publicSite(schoolId: string) {
  const now = new Date();
  const [school, blocks, gallery, events, testimonials, faculty] = await Promise.all([
    db.school.findUniqueOrThrow({ where: { id: schoolId }, include: { settings: true, branches: { where: { deletedAt: null } } } }),
    siteBlocks(schoolId),
    db.galleryImage.findMany({ where: { schoolId, deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], take: 60 }),
    db.event.findMany({ where: { schoolId, isPublic: true, deletedAt: null }, orderBy: { startsAt: "asc" } }),
    db.testimonial.findMany({ where: { schoolId, isPublished: true }, orderBy: { createdAt: "desc" }, take: 6 }),
    db.teacher.findMany({ where: { schoolId, showOnWebsite: true, staff: { isActive: true, deletedAt: null } }, include: { staff: { select: { name: true, designation: true, qualifications: true, photoFileId: true } } } }),
  ]);
  return {
    school, blocks, gallery,
    upcomingEvents: events.filter((e) => (e.endsAt ?? e.startsAt) >= now),
    pastEvents: events.filter((e) => (e.endsAt ?? e.startsAt) < now).reverse(),
    testimonials,
    faculty: faculty.map((f) => ({ id: f.id, name: f.staff.name, designation: f.staff.designation, qualifications: f.staff.qualifications, specialization: f.specialization, bio: f.bio, photoFileId: f.staff.photoFileId })),
  };
}
