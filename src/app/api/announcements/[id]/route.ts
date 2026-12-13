import { route } from "@/server/http";
import { saveAnnouncement } from "@/server/services/announcements";
import { announcementBody } from "@/server/bodies";

export const PUT = route({ auth: "announcements.manage", body: announcementBody }, async ({ ctx, params, body }) => saveAnnouncement(ctx, body, params.id));
