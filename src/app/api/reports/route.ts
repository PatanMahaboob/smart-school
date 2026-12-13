import { route, hasPermission } from "@/server/http";
import { REPORTS } from "@/server/services/reports";

/** Reports the signed-in user may run, with their filter keys. */
export const GET = route({ auth: "user" }, async ({ ctx }) =>
  Object.entries(REPORTS)
    .filter(([, r]) => hasPermission(ctx, r.permission))
    .map(([key, r]) => ({ key, label: r.label, filters: r.filters })),
);
