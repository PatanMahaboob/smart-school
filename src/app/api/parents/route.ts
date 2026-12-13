import { route, zPage, paging } from "@/server/http";
import { listParents } from "@/server/services/students";

export const GET = route({ auth: "parents.read", query: zPage }, async ({ ctx, query }) => listParents(ctx, { ...query, ...paging(query) }));
