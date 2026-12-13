import { route } from "@/server/http";
import { resendStaffActivation } from "@/server/services/staff";

export const POST = route({ auth: "staff.write" }, async ({ ctx, params }) => resendStaffActivation(ctx, params.id));
