import { z } from "zod";
import { route, zPage, paging } from "@/server/http";
import { listStudents, registerStudent } from "@/server/services/students";
import { studentSchema } from "@/lib/schemas";

export const GET = route(
  { auth: ["students.read", "students.read.assigned", "fees.read"], query: zPage.extend({ classId: z.string().optional(), sectionId: z.string().optional(), status: z.string().optional() }) },
  async ({ ctx, query }) => listStudents(ctx, { ...query, ...paging(query) }),
);

export const POST = route({ auth: "students.write", body: studentSchema }, async ({ ctx, body }) => registerStudent(ctx, body));
