import { route } from "@/server/http";
import { homeworkSubmissions } from "@/server/services/homework";

export const GET = route({ auth: ["homework.manage", "academics.manage"] }, async ({ ctx, params }) => homeworkSubmissions(ctx, params.id));
