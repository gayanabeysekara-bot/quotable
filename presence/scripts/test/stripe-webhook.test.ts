// Exercises the Stripe webhook path end to end without network:
// signed payload → signature check → applyStripeEvent → users row.
// Usage: STRIPE_SECRET_KEY=sk_test_x STRIPE_WEBHOOK_SECRET=whsec_x tsx scripts/test/stripe-webhook.test.ts <email> <plan>
import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const [email, plan] = process.argv.slice(2);
  const { stripe, applyStripeEvent } = await import("../../lib/billing");
  const { q1, pool } = await import("../../lib/db");
  const user = await q1<{ id: string }>("SELECT id FROM users WHERE email = $1", [email]);
  if (!user) throw new Error("no such user");
  const secret = process.env.STRIPE_WEBHOOK_SECRET!;
  const signed = (event: object) => {
    const payload = JSON.stringify(event);
    return { payload, header: stripe().webhooks.generateTestHeaderString({ payload, secret }) };
  };
  const verify = (e: object) => {
    const { payload, header } = signed(e);
    return stripe().webhooks.constructEvent(payload, header, secret);
  };

  // 1. Forged signature is rejected.
  const { payload } = signed({ id: "evt_x" });
  let rejected = false;
  try {
    stripe().webhooks.constructEvent(payload, "t=1,v1=deadbeef", secret);
  } catch {
    rejected = true;
  }
  console.log("forged signature rejected:", rejected);

  // 2. Checkout completed → plan + founding flag.
  const completed = {
    id: `evt_${Date.now()}_1`,
    type: "checkout.session.completed",
    data: { object: { object: "checkout.session", client_reference_id: user.id, customer: "cus_test", subscription: "sub_test_" + user.id.slice(0, 8), metadata: { userId: user.id, plan, founding: "true" } } },
  };
  console.log("checkout.session.completed:", await applyStripeEvent(verify(completed)));
  console.log("replay same event:", await applyStripeEvent(verify(completed)));
  console.log("user now:", await q1("SELECT plan, founding_member, subscription_status FROM users WHERE id = $1", [user.id]));
  await pool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
