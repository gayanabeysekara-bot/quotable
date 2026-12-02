import { endSession } from "@/lib/auth";
import { checkOrigin, handle } from "@/lib/http";

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  await endSession();
  return Response.json({ ok: true });
});
