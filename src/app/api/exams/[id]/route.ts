import { route } from "@/server/http";
import { examDetail } from "@/server/services/exams";

export const GET = route({ auth: ["exams.manage", "exams.approve", "marks.enter"] }, async ({ ctx, params }) => examDetail(ctx, params.id));
