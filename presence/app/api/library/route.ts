import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { listJobsForUser, publicJob } from "@/lib/jobs";

export const GET = handle(async () => {
  const user = await requireUser();
  return Response.json((await listJobsForUser(user.id)).map(publicJob));
});
