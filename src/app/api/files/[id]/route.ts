import { NextRequest } from "next/server";
import { db } from "@/server/db";
import { readObject, verifyFileSignature } from "@/server/storage";

/** Serves a private file only with a valid, unexpired HMAC signature (minted after authorization). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  if (!verifyFileSignature(id, sp.get("exp") ?? "", sp.get("sig") ?? "")) return new Response("Link expired or invalid", { status: 403 });
  const f = await db.fileObject.findUnique({ where: { id } });
  if (!f || f.deletedAt) return new Response("Not found", { status: 404 });
  const data = await readObject(f.storageKey);
  const inline = f.mimeType === "application/pdf" || f.mimeType.startsWith("image/");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${f.originalName.replace(/"/g, "")}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
