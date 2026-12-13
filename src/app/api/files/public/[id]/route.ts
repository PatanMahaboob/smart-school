import { db } from "@/server/db";
import { readObject } from "@/server/storage";

/** Website images (explicitly flagged public by CMS editors). Long-lived cache: ids are immutable. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await db.fileObject.findUnique({ where: { id } });
  if (!f || !f.isPublic || f.deletedAt) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(await readObject(f.storageKey)), {
    headers: { "Content-Type": f.mimeType, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
