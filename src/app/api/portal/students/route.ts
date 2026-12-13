import { route } from "@/server/http";
import { portalStudents } from "@/server/services/portal";

export const GET = route({ auth: ["portal.parent", "portal.student"] }, async ({ ctx }) => portalStudents(ctx));
