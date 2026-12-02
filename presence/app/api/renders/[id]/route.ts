import { getJob } from "@/lib/jobs";

export async function GET(_req: Request, ctx: RouteContext<"/api/renders/[id]">) {
  const { id } = await ctx.params;
  const job = await getJob(id);
  if (!job) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(job);
}
