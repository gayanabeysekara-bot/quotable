import { requireUser } from "@/lib/auth";
import { fail, handle } from "@/lib/http";
import { getJobForUser, publicJob } from "@/lib/jobs";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/renders/[id]">) => {
  const user = await requireUser();
  const job = await getJobForUser((await ctx.params).id, user.id);
  if (!job) fail(404, "Not found");
  return Response.json(publicJob(job));
});
