import { route } from "@/server/http";
import { saveEvent, deleteEvent } from "@/server/services/cms";
import { eventBody } from "@/server/cmsBodies";

export const PUT = route({ auth: "cms.manage", body: eventBody }, async ({ ctx, params, body }) => saveEvent(ctx, body, params.id));
export const DELETE = route({ auth: "cms.manage" }, async ({ ctx, params }) => deleteEvent(ctx, params.id));
