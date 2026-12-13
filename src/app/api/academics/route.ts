import { z } from "zod";
import { route } from "@/server/http";
import { structure } from "@/server/services/academics";

export const GET = route({ auth: ["academics.read", "academics.manage"], query: z.object({ academicYearId: z.string().optional() }) }, async ({ ctx, query }) =>
  structure(ctx, query.academicYearId),
);
