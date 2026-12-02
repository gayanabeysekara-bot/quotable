import { requireUser } from "@/lib/auth";
import { startCheckout } from "@/lib/billing";
import { checkOrigin, fail, handle, readJson } from "@/lib/http";

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  const user = await requireUser();
  const body = await readJson(request);
  if (body.plan !== "pro" && body.plan !== "executive") fail(400, "Unknown plan");
  return Response.json(await startCheckout(user, body.plan, body.billing === "yearly" ? "yearly" : "monthly"));
});
