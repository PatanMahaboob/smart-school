import { route } from "@/server/http";
import { deleteGalleryImage } from "@/server/services/cms";

export const DELETE = route({ auth: "cms.manage" }, async ({ ctx, params }) => deleteGalleryImage(ctx, params.id));
