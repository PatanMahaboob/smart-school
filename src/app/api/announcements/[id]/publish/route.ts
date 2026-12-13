import { route } from "@/server/http";
import { publishAnnouncement } from "@/server/services/announcements";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { audit } from "@/server/audit";

export const POST = route({ auth: "announcements.manage" }, async ({ ctx, params }) => {
  const a = await db.announcement.findFirst({ where: { id: params.id, schoolId: ctx.schoolId } });
  if (!a) throw notFound();
  const r = await publishAnnouncement(ctx.schoolId, a.id);
  await audit(ctx, "announcement.publish", "Announcement", a.id, { after: r });
  return r;
});
