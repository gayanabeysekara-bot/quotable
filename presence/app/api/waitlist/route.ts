// Waitlist for paid plans, used while Stripe isn't switched on.
import { q1 } from "@/lib/db";
import { checkOrigin, fail, handle, readJson, str } from "@/lib/http";

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  const body = await readJson(request);
  const email = str(body.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) fail(400, "Please enter a valid email address.");
  if (body.plan !== "pro" && body.plan !== "executive") fail(400, "Unknown plan");
  const billing = body.billing === "yearly" ? "yearly" : "monthly";
  const row = await q1("INSERT INTO waitlist (email, plan, billing) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING email", [
    email,
    body.plan,
    billing,
  ]);
  return Response.json({ ok: true, already: !row }, { status: row ? 201 : 200 });
});
