import { route } from "@/server/http";
import { approveExam } from "@/server/services/exams";

export const POST = route({ auth: "exams.approve" }, async ({ ctx, params }) => approveExam(ctx, params.id));
