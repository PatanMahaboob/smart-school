import { z } from "zod";
import { route } from "@/server/http";
import { studentProfile, updateStudent } from "@/server/services/students";
import { BLOOD_GROUPS } from "@/lib/schemas";

export const GET = route({ auth: "user" }, async ({ ctx, params }) => studentProfile(ctx, params.id));

export const PATCH = route(
  {
    auth: "students.write",
    body: z.object({
      firstName: z.string().trim().min(2).max(80).optional(), lastName: z.string().trim().min(2).max(80).optional(),
      bloodGroup: z.enum(BLOOD_GROUPS).nullable().optional(), address: z.string().max(250).nullable().optional(),
      status: z.enum(["ACTIVE", "INACTIVE", "ALUMNI", "TRANSFERRED"]).optional(), sectionId: z.string().optional(), rollNo: z.number().int().min(1).optional(),
    }),
  },
  async ({ ctx, params, body }) => updateStudent(ctx, params.id, body),
);
