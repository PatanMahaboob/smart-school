import { z } from "zod";
import { route } from "@/server/http";
import { inbox, markRead } from "@/server/services/portal";

export const GET = route({ auth: "user" }, async ({ ctx }) => inbox(ctx));
export const POST = route({ auth: "user", body: z.object({ ids: z.union([z.array(z.string()).max(200), z.literal("all")]) }) }, async ({ ctx, body }) => {
  await markRead(ctx, body.ids);
  return { ok: true };
});
