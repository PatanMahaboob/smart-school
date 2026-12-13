import { z } from "zod";
import { route } from "@/server/http";
import { assignTeacher } from "@/server/services/academics";

export const POST = route(
  { auth: "academics.manage", body: z.object({ sectionId: z.string(), subjectId: z.string(), teacherId: z.string().nullable() }) },
  async ({ ctx, body }) => assignTeacher(ctx, body),
);
