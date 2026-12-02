// Stripe's hosted billing portal: change card, see invoices, cancel.
import { requireUser } from "@/lib/auth";
import { portalUrl } from "@/lib/billing";
import { checkOrigin, handle } from "@/lib/http";

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  const user = await requireUser();
  return Response.json({ url: await portalUrl(user) });
});
