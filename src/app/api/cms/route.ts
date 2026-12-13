import { route } from "@/server/http";
import { db } from "@/server/db";
import { siteBlocks, SITE_BLOCKS } from "@/server/services/cms";

export const GET = route({ auth: "cms.manage" }, async ({ ctx }) => {
  const [blocks, gallery, events, testimonials] = await Promise.all([
    siteBlocks(ctx.schoolId),
    db.galleryImage.findMany({ where: { schoolId: ctx.schoolId, deletedAt: null }, orderBy: { createdAt: "desc" } }),
    db.event.findMany({ where: { schoolId: ctx.schoolId, deletedAt: null }, orderBy: { startsAt: "desc" } }),
    db.testimonial.findMany({ where: { schoolId: ctx.schoolId }, orderBy: { createdAt: "desc" } }),
  ]);
  return { blockTypes: SITE_BLOCKS, blocks, gallery, events, testimonials };
});
