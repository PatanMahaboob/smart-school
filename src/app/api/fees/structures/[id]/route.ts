import { route } from "@/server/http";
import { upsertStructure } from "@/server/services/fees";
import { structureBody } from "@/server/bodies";

export const PUT = route({ auth: "fees.manage", body: structureBody }, async ({ ctx, params, body }) => upsertStructure(ctx, { ...body, id: params.id }));
