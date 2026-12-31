import "server-only";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Private photo bucket (Neon object storage, or any S3-compatible store such
// as Cloudflare R2). Only object keys are saved in Postgres.
export const BUCKET = process.env.S3_BUCKET || "uploads";
export const MAX_FILE = 1024 * 1024; // 1 MB per photo, same as before

let client: S3Client | undefined;

export function storageConfigured(): boolean {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY &&
      process.env.AWS_ENDPOINT_URL_S3 &&
      process.env.AWS_REGION
  );
}

function s3(): S3Client {
  client ??= new S3Client({
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    region: process.env.AWS_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  return client;
}

export async function putObject(key: string, body: Buffer, contentType: string, metadata: Record<string, string>) {
  await s3().send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: contentType, Metadata: metadata }));
}

export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/bmp": "bmp",
  "image/tiff": "tif",
  "application/pdf": "pdf",
};

export function extensionFor(type: string): string {
  return EXTENSIONS[type.toLowerCase()] || "img";
}

// Check the file's real content, not just the type the browser claims.
export function validUpload(type: string, b: Buffer): boolean {
  const t = type.toLowerCase();
  if (t === "application/pdf") return b.subarray(0, 5).toString() === "%PDF-";
  if (!t.startsWith("image/")) return false;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true; // JPEG
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return true; // PNG
  if (b.length >= 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return true;
  if (b.length >= 12 && b.subarray(4, 8).toString() === "ftyp") return true; // HEIC/HEIF/AVIF
  if (b.length >= 2 && b.subarray(0, 2).toString() === "BM") return true; // BMP
  if (
    b.length >= 4 &&
    (b.subarray(0, 4).equals(Buffer.from([0x49, 0x49, 0x2a, 0x00])) || b.subarray(0, 4).equals(Buffer.from([0x4d, 0x4d, 0x00, 0x2a])))
  )
    return true; // TIFF
  if (b.length >= 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString())) return true;
  return false;
}
