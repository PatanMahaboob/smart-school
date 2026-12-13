import { route } from "@/server/http";
import { cancelAnnouncement } from "@/server/services/announcements";

export const POST = route({ auth: "announcements.manage" }, async ({ ctx, params }) => cancelAnnouncement(ctx, params.id));
