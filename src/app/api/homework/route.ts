import { z } from "zod";
import { route, zDate } from "@/server/http";
import { createHomework, listHomeworkForStaff } from "@/server/services/homework";

export const GET = route({ auth: ["homework.manage", "academics.manage"], query: z.object({ sectionId: z.string().optional() }) }, async ({ ctx, query }) => listHomeworkForStaff(ctx, query));
export const POST = route(
  {
    auth: "homework.manage",
    body: z.object({
      sectionId: z.string(), subjectId: z.string(), title: z.string().trim().min(3).max(120), description: z.string().trim().min(3).max(4000),
      dueDate: zDate, attachmentIds: z.array(z.string()).max(5).default([]), allowSubmission: z.boolean().default(true),
    }),
  },
  async ({ ctx, body }) => createHomework(ctx, body),
);
