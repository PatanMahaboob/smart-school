import { route } from "@/server/http";
import { saveUpload } from "@/server/storage";
import { badRequest, forbidden } from "@/server/errors";
import { hasPermission } from "@/server/http";

/** Authenticated upload (multipart: file, public=1 for website images). */
export const POST = route({ auth: "user", rateLimit: { name: "upload", limit: 60, windowSec: 600, by: "user" } }, async ({ req, ctx }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("No file uploaded");
  const isPublic = form?.get("public") === "1";
  if (isPublic && !hasPermission(ctx, ["cms.manage", "settings.manage"])) throw forbidden();
  const f = await saveUpload({
    schoolId: ctx.schoolId, data: Buffer.from(await file.arrayBuffer()), originalName: file.name, uploadedById: ctx.user.id, isPublic,
    allowed: isPublic ? ["image/jpeg", "image/png", "image/webp"] : undefined,
  });
  return { id: f.id, name: f.originalName, mimeType: f.mimeType, size: f.size };
});
