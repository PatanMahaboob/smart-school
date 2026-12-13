import { route } from "@/server/http";
import { studentResults } from "@/server/services/exams";

export const GET = route({ auth: "user" }, async ({ ctx, params }) => studentResults(ctx, params.id));
