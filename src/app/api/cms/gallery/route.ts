import { z } from "zod";
import { route } from "@/server/http";
import { addGalleryImage } from "@/server/services/cms";

export const POST = route({ auth: "cms.manage", body: z.object({ fileId: z.string(), caption: z.string().max(150).optional(), album: z.string().max(40).optional() }) }, async ({ ctx, body }) =>
  addGalleryImage(ctx, body),
);
