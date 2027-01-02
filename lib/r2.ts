import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import crypto from "crypto";

const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET_NAME?.trim();
  const publicUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
    throw new Error(
      "Cloudflare R2 credentials missing! Please set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_PUBLIC_URL in .env.local."
    );
  }

  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl };
}

let cachedClient: S3Client | null = null;
let cachedAccountId: string | null = null;

export function getR2Client(): { client: S3Client; bucket: string; publicUrl: string } {
  const cfg = getR2Config();
  if (!cachedClient || cachedAccountId !== cfg.accountId) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
    cachedAccountId = cfg.accountId;
  }
  return { client: cachedClient, bucket: cfg.bucket, publicUrl: cfg.publicUrl };
}

function sanitizeSegment(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function buildPublicUrl(publicBase: string, key: string): string {
  const cleanKey = key.replace(/^\/+/, "");
  return `${publicBase}/${cleanKey}`;
}

/**
 * Extracts the R2 object key from a full public URL or returns the input if already a key.
 */
export function extractR2Key(urlOrKey: string): string {
  if (!urlOrKey) return "";
  if (!urlOrKey.startsWith("http://") && !urlOrKey.startsWith("https://")) {
    return urlOrKey.replace(/^\/+/, "");
  }
  try {
    const parsed = new URL(urlOrKey);
    return decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  } catch {
    return urlOrKey;
  }
}

export function isR2Url(url: string): boolean {
  if (!url) return false;
  const publicUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");
  if (publicUrl && url.startsWith(publicUrl)) return true;
  return url.includes(".r2.dev/") || url.includes(".r2.cloudflarestorage.com/");
}

export type R2UploadResult = {
  url: string;
  publicId: string;
  key: string;
  format: string;
  width?: number;
  height?: number;
  sizeBytes: number;
  originalSizeBytes: number;
};

/**
 * Optimizes an image buffer (auto-orient, resize max dimension, convert to WebP, strip metadata).
 * Keeps animated GIFs intact to preserve animation.
 */
export async function optimizeImageBuffer(
  buffer: Buffer,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    mimeType?: string;
  }
): Promise<{
  buffer: Buffer;
  contentType: string;
  extension: string;
  width?: number;
  height?: number;
}> {
  const mime = (options?.mimeType || "").toLowerCase();
  if (mime === "image/gif") {
    return {
      buffer,
      contentType: "image/gif",
      extension: "gif",
    };
  }

  const maxWidth = options?.maxWidth ?? 1600;
  const maxHeight = options?.maxHeight ?? 1600;
  const quality = options?.quality ?? 80;

  const sharpOptions = {
    failOn: "none" as const,
    limitInputPixels: 40_000_000, // 40 MP cap against decompression bombs
    sequentialRead: true,
  };

  // Validate real decoded image format (blocks spoofed extensions, SVG XSS, HTML/JS polyglots)
  const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "avif", "gif"]);
  const meta = await sharp(buffer, sharpOptions).metadata();
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
    throw new Error("Invalid or unsupported image content.");
  }

  const { data, info } = await sharp(buffer, sharpOptions)
    .rotate()
    .resize({
      width: maxWidth,
      height: maxHeight,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    contentType: "image/webp",
    extension: "webp",
    width: info.width,
    height: info.height,
  };
}

/**
 * Uploads an image buffer directly to Cloudflare R2 after optimizing to WebP.
 */
export async function uploadImageToR2(
  buffer: Buffer,
  folder = "charan_academy",
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    mimeType?: string;
    fileName?: string;
  }
): Promise<R2UploadResult> {
  const { client, bucket, publicUrl } = getR2Client();
  const originalSizeBytes = buffer.byteLength;

  const optimized = await optimizeImageBuffer(buffer, {
    maxWidth: options?.maxWidth,
    maxHeight: options?.maxHeight,
    quality: options?.quality,
    mimeType: options?.mimeType,
  });

  const safeFolder = sanitizeSegment(folder) || "uploads";
  const uniqueId = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  const baseName = options?.fileName
    ? sanitizeSegment(options.fileName.replace(/\.[^/.]+$/, "")).slice(0, 40)
    : "";
  const key = `${safeFolder}/${baseName ? `${baseName}-` : ""}${uniqueId}.${optimized.extension}`;

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: optimized.buffer,
      ContentType: optimized.contentType,
      CacheControl: IMMUTABLE_CACHE_CONTROL,
    })
  );

  return {
    url: buildPublicUrl(publicUrl, key),
    publicId: key,
    key,
    format: optimized.extension,
    width: optimized.width,
    height: optimized.height,
    sizeBytes: optimized.buffer.byteLength,
    originalSizeBytes,
  };
}

/**
 * Uploads any file (images auto-optimized to WebP, PDFs, Word docs, ZIPs) to Cloudflare R2.
 */
export async function uploadFileToR2(
  buffer: Buffer,
  originalFileName: string,
  mimeType: string,
  folder = "charan_community_attachments"
): Promise<R2UploadResult> {
  const normalizedMime = (mimeType || "application/octet-stream").toLowerCase();

  if (normalizedMime.startsWith("image/")) {
    return uploadImageToR2(buffer, folder, {
      mimeType: normalizedMime,
      fileName: originalFileName,
    });
  }

  const { client, bucket, publicUrl } = getR2Client();
  const safeFolder = sanitizeSegment(folder) || "files";
  const extMatch = originalFileName.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : normalizedMime.split("/")[1] || "bin";
  const baseName = sanitizeSegment(originalFileName.replace(/\.[^/.]+$/, "")).slice(0, 50) || "file";
  const uniqueId = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  const key = `${safeFolder}/${baseName}-${uniqueId}.${ext}`;

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: normalizedMime,
      CacheControl: IMMUTABLE_CACHE_CONTROL,
    })
  );

  return {
    url: buildPublicUrl(publicUrl, key),
    publicId: key,
    key,
    format: ext,
    sizeBytes: buffer.byteLength,
    originalSizeBytes: buffer.byteLength,
  };
}

/**
 * Safely deletes an object from Cloudflare R2 by key or public URL.
 */
export async function deleteFromR2(
  publicIdOrUrl: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const key = extractR2Key(publicIdOrUrl);
    if (!key) return { success: true };

    // Strict key validation against path traversal, null bytes, and oversized keys
    if (
      key.length > 512 ||
      /[\x00-\x1f\x7f\\]/.test(key) ||
      key.split("/").some((seg) => seg === ".." || seg === "." || seg.length === 0)
    ) {
      return { success: false, error: "Invalid object key." };
    }

    const { client, bucket } = getR2Client();
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );
    return { success: true };
  } catch (err: any) {
    console.error("[deleteFromR2] Error deleting object:", err?.message || err);
    return { success: false, error: err?.message || "Failed to delete R2 object." };
  }
}

/**
 * Generates a short-lived signed GET URL for private R2 objects (e.g. course PDFs).
 */
export async function getSignedR2Url(
  keyOrUrl: string,
  options?: { expiresSeconds?: number; downloadFileName?: string }
): Promise<string> {
  const key = extractR2Key(keyOrUrl);
  const { client, bucket } = getR2Client();

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ...(options?.downloadFileName
      ? {
          ResponseContentDisposition: `attachment; filename="${options.downloadFileName.replace(/"/g, "")}"`,
        }
      : {}),
  });

  return getSignedUrl(client, command, {
    expiresIn: options?.expiresSeconds ?? 3600,
  });
}
