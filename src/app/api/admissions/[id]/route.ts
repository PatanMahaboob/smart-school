import { route } from "@/server/http";
import { getAdmission } from "@/server/services/admissions";

export const GET = route({ auth: "admissions.read" }, async ({ ctx, params }) => getAdmission(ctx, params.id));
