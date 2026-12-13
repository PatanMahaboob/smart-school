import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { put as blobPut, get as blobGet } from "@vercel/blob";
import { db } from "./db";
import { env } from "./env";
import { hmacHex, safeEqual } from "./crypto";
import { badRequest } from "./errors";

export const ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Detects the real type from magic bytes. Only the formats we accept are recognised. */
export function sniffType(b: Buffer): { mime: string; ext: string } | null {
  if (b.length >= 5 && b.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

let s3: S3Client | null = null;
function s3c() {
  if (!s3) s3 = new S3Client({ region: env().S3_REGION, endpoint: env().S3_ENDPOINT, forcePathStyle: !!env().S3_ENDPOINT });
  return s3;
}

function localPath(key: string) {
  const root = path.resolve(env().STORAGE_DIR);
  const p = path.resolve(root, key);
  if (!p.startsWith(root + path.sep)) throw badRequest("Invalid storage key");
  return p;
}

/**
 * Validates by magic bytes (never trusts the client-supplied type or extension),
 * stores under a random key, and records metadata.
 */
export async function saveUpload(opts: {
  schoolId: string;
  data: Buffer;
  originalName: string;
  uploadedById?: string | null;
  isPublic?: boolean;
  allowed?: readonly string[];
}) {
  if (opts.data.length === 0) throw badRequest("Empty file");
  if (opts.data.length > MAX_UPLOAD_BYTES) throw badRequest("File exceeds the 5 MB limit");
  const ft = sniffType(opts.data);
  const allowed = opts.allowed ?? ALLOWED_MIME;
  if (!ft || !allowed.includes(ft.mime)) throw badRequest("Only PDF, JPG, PNG or WEBP files are allowed");

  const key = `${opts.schoolId}/${new Date().getUTCFullYear()}/${crypto.randomUUID()}.${ft.ext}`;
  if (env().STORAGE_DRIVER === "s3") {
    await s3c().send(new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: key, Body: opts.data, ContentType: ft.mime }));
  } else if (env().STORAGE_DRIVER === "blob") {
    // Private Vercel Blob store: objects are only readable with the server's token, never by URL.
    await blobPut(key, opts.data, { access: "private", contentType: ft.mime, addRandomSuffix: false });
  } else {
    const p = localPath(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, opts.data, { mode: 0o600 });
  }
  const safeName = opts.originalName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || `file.${ft.ext}`;
  return db.fileObject.create({
    data: {
      schoolId: opts.schoolId,
      storageKey: key,
      originalName: safeName,
      mimeType: ft.mime,
      size: opts.data.length,
      isPublic: !!opts.isPublic,
      uploadedById: opts.uploadedById ?? null,
    },
  });
}

export async function readObject(storageKey: string): Promise<Buffer> {
  if (env().STORAGE_DRIVER === "s3") {
    const r = await s3c().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: storageKey }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  if (env().STORAGE_DRIVER === "blob") {
    const r = await blobGet(storageKey, { access: "private" });
    if (!r || r.statusCode !== 200) throw new Error("Stored file not found");
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  }
  return fs.readFile(localPath(storageKey));
}

/** Short-lived signed URL. Call only after the caller has been authorized for the file. */
export async function signedFileUrl(fileId: string, ttlSec = 300) {
  if (env().STORAGE_DRIVER === "s3") {
    const f = await db.fileObject.findUniqueOrThrow({ where: { id: fileId } });
    return getSignedUrl(s3c(), new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: f.storageKey }), { expiresIn: ttlSec });
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = hmacHex(env().SESSION_SECRET, `file:${fileId}:${exp}`);
  return `/api/files/${fileId}?exp=${exp}&sig=${sig}`;
}

export function verifyFileSignature(fileId: string, exp: string, sig: string) {
  const e = Number(exp);
  if (!Number.isFinite(e) || e < Date.now() / 1000) return false;
  return safeEqual(hmacHex(env().SESSION_SECRET, `file:${fileId}:${e}`), sig);
}

export const publicFileUrl = (fileId: string | null | undefined) => (fileId ? `/api/files/public/${fileId}` : null);
