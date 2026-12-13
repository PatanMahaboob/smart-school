import { route } from "@/server/http";
import { dispatchDue } from "@/server/notifications/engine";

/** Manually run the delivery sweeper (normally done every minute by the worker). */
export const POST = route({ auth: "notifications.manage", rateLimit: { name: "dispatch", limit: 6, windowSec: 60, by: "user" } }, async () => dispatchDue());
