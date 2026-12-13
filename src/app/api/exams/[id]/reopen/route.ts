import { route } from "@/server/http";
import { reopenExam } from "@/server/services/exams";

export const POST = route({ auth: "exams.approve" }, async ({ ctx, params }) => reopenExam(ctx, params.id));
