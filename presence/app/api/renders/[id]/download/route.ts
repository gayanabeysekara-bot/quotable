// Checks ownership, then redirects to a short-lived signed storage URL.
// ?format=wide|vertical  ?inline=1 to play instead of download.
import { requireUser } from "@/lib/auth";
import { fail, handle } from "@/lib/http";
import { getJobForUser } from "@/lib/jobs";
import { signedDownloadUrl } from "@/lib/storage";

export const GET = handle(async (request: Request, ctx: RouteContext<"/api/renders/[id]/download">) => {
  const user = await requireUser();
  const job = await getJobForUser((await ctx.params).id, user.id);
  if (!job) fail(404, "Not found");
  if (job.status === "expired") fail(410, "This video has expired. Free videos are kept for 7 days.");
  if (job.status !== "done" || !job.outputs) fail(404, "Not ready yet");

  const sp = new URL(request.url).searchParams;
  const vertical = sp.get("format") === "vertical";
  const key = vertical ? job.outputs.verticalKey : job.outputs.wideKey;
  const name = job.file_name.replace(/\.mp4$/, vertical ? "_9x16.mp4" : "_16x9.mp4");
  const url = await signedDownloadUrl(key, { downloadName: sp.get("inline") === "1" ? undefined : name, ttlSec: 600 });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
});
