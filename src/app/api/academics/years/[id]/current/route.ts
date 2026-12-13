import { route } from "@/server/http";
import { setCurrentYear } from "@/server/services/academics";

export const POST = route({ auth: "academics.manage" }, async ({ ctx, params }) => setCurrentYear(ctx, params.id));
