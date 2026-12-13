import { route } from "@/server/http";
import { resendActivation } from "@/server/services/students";

export const POST = route({ auth: "parents.write" }, async ({ ctx, params }) => resendActivation(ctx, params.id));
