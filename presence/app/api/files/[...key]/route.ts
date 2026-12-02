// Local storage driver endpoint: signed, expiring GET (with Range, for video) and PUT.
// Only used when STORAGE_DRIVER=local; with S3/R2 the browser talks to the bucket directly.
import { Readable } from "node:stream";
import { localReadStream, localStat, localWrite, storageDriver, verifyLocalGrant } from "@/lib/storage";

const TYPES: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/quicktime",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
};

// Files are user uploads: never let the browser run them as a page.
const SAFE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Access-Control-Allow-Origin": "*", // signed URLs only; needed for fonts loaded by the renderer
  "Cache-Control": "private, max-age=300",
};

async function grantFor(request: Request, ctx: RouteContext<"/api/files/[...key]">, op: "get" | "put") {
  if (storageDriver !== "local") return null;
  const key = (await ctx.params).key.join("/");
  const g = verifyLocalGrant(key, new URL(request.url).searchParams);
  return g && g.op === op ? g : null;
}

export async function GET(request: Request, ctx: RouteContext<"/api/files/[...key]">) {
  const g = await grantFor(request, ctx, "get");
  if (!g) return new Response("Link expired or invalid", { status: 403 });
  let size: number;
  try {
    size = (await localStat(g.key)).size;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const ext = g.key.split(".").pop()?.toLowerCase() ?? "";
  const headers: Record<string, string> = {
    ...SAFE_HEADERS,
    "Content-Type": TYPES[ext] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
  };
  if (g.dl) headers["Content-Disposition"] = `attachment; filename="${g.dl.replace(/[^\w.-]/g, "_")}"`;

  const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && size > 0) {
    let start = range[1] ? Number(range[1]) : NaN;
    let end = range[2] ? Number(range[2]) : size - 1;
    if (Number.isNaN(start)) {
      start = Math.max(0, size - end); // suffix range: last N bytes
      end = size - 1;
    }
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
    }
    return new Response(Readable.toWeb(localReadStream(g.key, { start, end })) as ReadableStream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(Readable.toWeb(localReadStream(g.key)) as ReadableStream, {
    headers: { ...headers, "Content-Length": String(size) },
  });
}

export async function PUT(request: Request, ctx: RouteContext<"/api/files/[...key]">) {
  const g = await grantFor(request, ctx, "put");
  if (!g) return new Response("Upload link expired or invalid", { status: 403 });
  if (!request.body) return new Response("Empty body", { status: 400 });
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (g.max && declared > g.max) return new Response("File too large", { status: 413 });
  try {
    await localWrite(g.key, request.body, g.max ?? 0);
  } catch (e) {
    const tooBig = e instanceof Error && e.message === "too large";
    return new Response(tooBig ? "File too large" : "Upload failed", { status: tooBig ? 413 : 500 });
  }
  return new Response(null, { status: 200, headers: { "Access-Control-Allow-Origin": "*" } });
}
