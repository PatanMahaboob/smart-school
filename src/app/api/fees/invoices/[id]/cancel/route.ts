import { z } from "zod";
import { route } from "@/server/http";
import { cancelInvoice } from "@/server/services/fees";

export const POST = route({ auth: "fees.manage", body: z.object({ reason: z.string().trim().min(3).max(200) }) }, async ({ ctx, params, body }) =>
  cancelInvoice(ctx, params.id, body.reason),
);
