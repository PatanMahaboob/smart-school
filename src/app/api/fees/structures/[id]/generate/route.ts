import { z } from "zod";
import { route } from "@/server/http";
import { generateInvoices } from "@/server/services/fees";

export const POST = route({ auth: "fees.manage", body: z.object({ notifyParents: z.boolean().default(true) }) }, async ({ ctx, params, body }) =>
  generateInvoices(ctx, params.id, body),
);
