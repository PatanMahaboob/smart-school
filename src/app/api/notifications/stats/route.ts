import { route } from "@/server/http";
import { db } from "@/server/db";
import { describeIntegration } from "@/server/integrations";

export const GET = route({ auth: "notifications.manage" }, async ({ ctx }) => {
  const since = new Date(Date.now() - 30 * 864e5);
  const [byStatus, byChannel, wa, smtp] = await Promise.all([
    db.notification.groupBy({ by: ["status"], where: { schoolId: ctx.schoolId, createdAt: { gte: since } }, _count: true }),
    db.notification.groupBy({ by: ["channel"], where: { schoolId: ctx.schoolId, createdAt: { gte: since } }, _count: true }),
    describeIntegration(ctx.schoolId, "whatsapp"),
    describeIntegration(ctx.schoolId, "smtp"),
  ]);
  return {
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    byChannel: Object.fromEntries(byChannel.map((s) => [s.channel, s._count])),
    channels: { whatsapp: wa.configured, email: smtp.configured },
  };
});
