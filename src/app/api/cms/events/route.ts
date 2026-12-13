import { route } from "@/server/http";
import { saveEvent } from "@/server/services/cms";
import { eventBody } from "@/server/cmsBodies";

export const POST = route({ auth: "cms.manage", body: eventBody }, async ({ ctx, body }) => saveEvent(ctx, body));
