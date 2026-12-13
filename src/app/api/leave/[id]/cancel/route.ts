import { route } from "@/server/http";
import { cancelLeave } from "@/server/services/staff";

export const POST = route({ auth: "leave.apply" }, async ({ ctx, params }) => cancelLeave(ctx, params.id));
