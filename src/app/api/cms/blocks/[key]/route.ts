import { z } from "zod";
import { route } from "@/server/http";
import { saveBlock, type BlockKey } from "@/server/services/cms";

export const PUT = route(
  {
    auth: "cms.manage",
    body: z.object({
      title: z.string().max(150).nullable().optional(), subtitle: z.string().max(300).nullable().optional(), body: z.string().max(8000).nullable().optional(),
      imageFileId: z.string().nullable().optional(), items: z.array(z.object({ title: z.string().max(100), text: z.string().max(500).optional(), icon: z.string().max(30).optional() })).max(20).nullable().optional(),
    }),
  },
  async ({ ctx, params, body }) => saveBlock(ctx, params.key as BlockKey, body),
);
