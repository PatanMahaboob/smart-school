import { route } from "@/server/http";
import { retryNotification } from "@/server/notifications/engine";
import { badRequest } from "@/server/errors";
import { audit } from "@/server/audit";

export const POST = route({ auth: "notifications.manage" }, async ({ ctx, params }) => {
  if (!(await retryNotification(ctx.schoolId, params.id))) throw badRequest("Only failed, not-configured or cancelled notifications can be retried");
  await audit(ctx, "notification.retry", "Notification", params.id);
  return { ok: true };
});
