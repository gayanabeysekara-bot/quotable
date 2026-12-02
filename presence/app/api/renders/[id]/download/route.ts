import { createReadStream, promises as fs } from "node:fs";
import { Readable } from "node:stream";
import { getJob, outputPath } from "@/lib/jobs";
import type { Format } from "@/lib/templates";

// Streams a finished MP4. In production this becomes a short-lived signed storage URL.
export async function GET(request: Request, ctx: RouteContext<"/api/renders/[id]/download">) {
  const { id } = await ctx.params;
  const format: Format = new URL(request.url).searchParams.get("format") === "vertical" ? "vertical" : "wide";
  const job = await getJob(id);
  if (!job || job.status !== "done") return Response.json({ error: "Not ready" }, { status: 404 });

  const file = outputPath(id, format);
  let size: number;
  try {
    size = (await fs.stat(file)).size;
  } catch {
    return Response.json({ error: "File missing" }, { status: 404 });
  }
  const name = format === "vertical" ? job.fileName.replace(/\.mp4$/, "_9x16.mp4") : job.fileName.replace(/\.mp4$/, "_16x9.mp4");
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
