import { route } from "@/server/http";
import { childOverview } from "@/server/services/portal";

export const GET = route({ auth: ["portal.parent", "portal.student"] }, async ({ ctx, params }) => childOverview(ctx, params.id));
