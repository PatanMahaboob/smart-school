import { route } from "@/server/http";
import { publishExam } from "@/server/services/exams";

export const POST = route({ auth: "exams.approve" }, async ({ ctx, params }) => publishExam(ctx, params.id));
