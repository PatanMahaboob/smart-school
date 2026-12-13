import { route } from "@/server/http";
import { saveUpload } from "@/server/storage";
import { resolvePublicSchool } from "@/server/school";
import { badRequest } from "@/server/errors";

/** Anonymous upload for admission documents: private, rate-limited, magic-byte validated. */
export const POST = route({ auth: "public", rateLimit: { name: "pub-upload", limit: 20, windowSec: 3600 } }, async ({ req }) => {
  const school = await resolvePublicSchool(req.headers.get("host"));
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("No file uploaded");
  const f = await saveUpload({ schoolId: school.id, data: Buffer.from(await file.arrayBuffer()), originalName: file.name });
  return { id: f.id, name: f.originalName, size: f.size, mimeType: f.mimeType };
});
