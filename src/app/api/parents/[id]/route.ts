import { z } from "zod";
import { route } from "@/server/http";
import { updateParent } from "@/server/services/students";
import { mobile } from "@/lib/schemas";

export const PATCH = route(
  {
    auth: "parents.write",
    body: z.object({
      name: z.string().trim().min(2).max(80).optional(), phone: mobile.optional(), whatsappNumber: mobile.nullable().optional(),
      email: z.string().email().nullable().optional(), occupation: z.string().max(80).nullable().optional(), address: z.string().max(250).nullable().optional(),
      whatsappOptIn: z.boolean().optional(),
    }),
  },
  async ({ ctx, params, body }) => updateParent(ctx, params.id, body),
);
