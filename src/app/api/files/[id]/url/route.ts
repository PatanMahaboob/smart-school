import { route } from "@/server/http";
import { fileLink } from "@/server/services/files";

export const GET = route({ auth: "user" }, async ({ ctx, params }) => fileLink(ctx, params.id));
