// Object storage for uploads and finished MP4s.
//   STORAGE_DRIVER=s3    → any S3-compatible bucket (AWS S3, Cloudflare R2): direct-to-bucket
//                          uploads and downloads with presigned URLs.
//   STORAGE_DRIVER=local → files under $PRESENCE_DATA_DIR/storage, served by /api/files with
//                          HMAC-signed, expiring URLs. Default, for development.
// Both hand out short-lived signed URLs, so the browser never proxies big files through
// our own routes in production, and links expire.
import { createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const DATA_DIR = path.resolve(process.env.PRESENCE_DATA_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), ".data"));
const LOCAL_ROOT = path.join(DATA_DIR, "storage");
const driver = process.env.STORAGE_DRIVER === "s3" ? "s3" : "local";

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

// ---------------- key safety ----------------
const KEY_RE = /^[a-z0-9][a-z0-9/_.-]{0,250}$/i;
export function assertKey(key: string) {
  if (!KEY_RE.test(key) || key.includes("..") || key.includes("//")) throw new Error("bad storage key");
}
function localPath(key: string) {
  assertKey(key);
  const p = path.join(LOCAL_ROOT, key);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error("bad storage key");
  return p;
}

// ---------------- local signing ----------------
function secret() {
  const s = process.env.STORAGE_SIGNING_SECRET;
  if (!s || s.length < 16) throw new Error("STORAGE_SIGNING_SECRET must be set (16+ chars)");
  return s;
}
function sign(parts: string[]) {
  return createHmac("sha256", secret()).update(parts.join("\n")).digest("base64url");
}
export type LocalGrant = { op: "get" | "put"; key: string; exp: number; max?: number; ct?: string; dl?: string };

function localUrl(g: LocalGrant) {
  const params = new URLSearchParams({ op: g.op, exp: String(g.exp) });
  if (g.max != null) params.set("max", String(g.max));
  if (g.ct) params.set("ct", g.ct);
  if (g.dl) params.set("dl", g.dl);
  params.set("sig", sign([g.op, g.key, String(g.exp), String(g.max ?? ""), g.ct ?? "", g.dl ?? ""]));
  return `${appUrl()}/api/files/${g.key}?${params}`;
}

/** Validates a signed local URL. Returns the grant, or null if forged or expired. */
export function verifyLocalGrant(key: string, sp: URLSearchParams): LocalGrant | null {
  const op = sp.get("op");
  const exp = Number(sp.get("exp"));
  const max = sp.get("max");
  const ct = sp.get("ct") ?? "";
  const dl = sp.get("dl") ?? "";
  const sig = sp.get("sig") ?? "";
  if ((op !== "get" && op !== "put") || !Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  try {
    assertKey(key);
  } catch {
    return null;
  }
  const expected = Buffer.from(sign([op, key, String(exp), max ?? "", ct, dl]));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { op, key, exp, max: max ? Number(max) : undefined, ct: ct || undefined, dl: dl || undefined };
}

// ---------------- S3 ----------------
type S3Mod = typeof import("@aws-sdk/client-s3");
let s3: { client: InstanceType<S3Mod["S3Client"]>; mod: S3Mod; bucket: string } | null = null;
async function getS3() {
  if (!s3) {
    const mod = await import("@aws-sdk/client-s3");
    const bucket = process.env.S3_BUCKET;
    if (!bucket) throw new Error("S3_BUCKET is not set");
    const client = new mod.S3Client({
      region: process.env.S3_REGION ?? "auto",
      endpoint: process.env.S3_ENDPOINT || undefined, // e.g. https://<account>.r2.cloudflarestorage.com
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
      credentials:
        process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
          : undefined,
    });
    s3 = { client, mod, bucket };
  }
  return s3;
}
async function presign(cmd: object, ttl: number) {
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const { client } = await getS3();
  // The presigner and client ship separate copies of the same Command types.
  return getSignedUrl(client as never, cmd as never, { expiresIn: ttl });
}

// ---------------- public API ----------------
export const storageDriver = driver;

/** URL + headers the browser uses to upload one file straight to storage. */
export async function signedUploadUrl(key: string, contentType: string, maxBytes: number, ttlSec = 3600) {
  assertKey(key);
  if (driver === "s3") {
    const { mod, bucket } = await getS3();
    const url = await presign(new mod.PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), ttlSec);
    return { url, method: "PUT" as const, headers: { "Content-Type": contentType } };
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  return { url: localUrl({ op: "put", key, exp, max: maxBytes, ct: contentType }), method: "PUT" as const, headers: { "Content-Type": contentType } };
}

/** Short-lived download URL. `downloadName` forces a file download with that name. */
export async function signedDownloadUrl(key: string, opts: { downloadName?: string; ttlSec?: number } = {}) {
  assertKey(key);
  const ttl = opts.ttlSec ?? 3600;
  if (driver === "s3") {
    const { mod, bucket } = await getS3();
    return presign(
      new mod.GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ResponseContentDisposition: opts.downloadName ? `attachment; filename="${opts.downloadName}"` : undefined,
      }),
      ttl,
    );
  }
  return localUrl({ op: "get", key, exp: Math.floor(Date.now() / 1000) + ttl, dl: opts.downloadName });
}

/** Size in bytes if the object exists, else null. */
export async function objectSize(key: string): Promise<number | null> {
  if (driver === "s3") {
    const { client, mod, bucket } = await getS3();
    try {
      const head = await client.send(new mod.HeadObjectCommand({ Bucket: bucket, Key: key }));
      return head.ContentLength ?? 0;
    } catch {
      return null;
    }
  }
  try {
    return (await fs.stat(localPath(key))).size;
  } catch {
    return null;
  }
}

/** Upload a file from the worker's disk. */
export async function putFile(key: string, file: string, contentType: string) {
  if (driver === "s3") {
    const { client, mod, bucket } = await getS3();
    const size = (await fs.stat(file)).size;
    await client.send(
      new mod.PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(file), ContentType: contentType, ContentLength: size }),
    );
    return;
  }
  const dest = localPath(key);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(file, dest);
}

export async function deleteObject(key: string) {
  if (driver === "s3") {
    const { client, mod, bucket } = await getS3();
    await client.send(new mod.DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => {});
    return;
  }
  await fs.rm(localPath(key), { force: true });
}

// ---------------- local driver: used by /api/files ----------------
export async function localWrite(key: string, body: ReadableStream<Uint8Array>, maxBytes: number) {
  const dest = localPath(key);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.${process.pid}.${Date.now()}.part`;
  let total = 0;
  const limited = Readable.fromWeb(body as import("node:stream/web").ReadableStream).map((chunk: Buffer) => {
    total += chunk.length;
    if (total > maxBytes) throw new Error("too large");
    return chunk;
  });
  try {
    await pipeline(limited, createWriteStream(tmp));
    await fs.rename(tmp, dest);
    return total;
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}

export function localStat(key: string) {
  return fs.stat(localPath(key));
}

export function localReadStream(key: string, range?: { start: number; end: number }) {
  return createReadStream(localPath(key), range);
}
