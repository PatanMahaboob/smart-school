import { route } from "@/server/http";
import { homeworkForStudent } from "@/server/services/homework";

export const GET = route({ auth: ["portal.parent", "portal.student"] }, async ({ ctx, params }) => homeworkForStudent(ctx, params.id));
