import { requireUser } from "@/lib/auth";
import { checkOrigin, handle } from "@/lib/http";
import { completeUpload, publicMedia } from "@/lib/media";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/uploads/[id]/complete">) => {
  checkOrigin(request);
  const user = await requireUser();
  const m = await completeUpload(user, (await ctx.params).id);
  return Response.json({ media: await publicMedia(m) });
});
