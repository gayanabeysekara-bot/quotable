// Stripe subscriptions at Founding Member or regular prices.
// Switched on by STRIPE_SECRET_KEY (+ STRIPE_WEBHOOK_SECRET for the webhook).
// Prices come from lib/plans.ts, so no prices need creating in the Stripe dashboard.
import Stripe from "stripe";
import { q, q1 } from "./db";
import { fail } from "./http";
import { FOUNDING_OFFER, PLANS, isPlanId, type Billing, type PlanId } from "./plans";
import type { User } from "./auth";

export const billingEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

let client: Stripe | null = null;
export function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) fail(503, "Payments aren't switched on yet.");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Founding offer: first N paid members, or the first D days after launch — whichever ends first. */
export async function foundingStatus() {
  const row = await q1<{ taken: string; first: string | null }>(
    "SELECT count(*) FILTER (WHERE founding_member) AS taken, min(created_at) AS first FROM users",
  );
  const taken = Number(row?.taken ?? 0);
  const launch = process.env.PRESENCE_LAUNCH_DATE ? new Date(process.env.PRESENCE_LAUNCH_DATE) : row?.first ? new Date(row.first) : new Date();
  const endsAt = new Date(launch.getTime() + FOUNDING_OFFER.days * 864e5);
  const seatsLeft = Math.max(0, FOUNDING_OFFER.seats - taken);
  return { open: seatsLeft > 0 && Date.now() < endsAt.getTime(), seatsLeft, endsAt: endsAt.toISOString() };
}

function priceCents(plan: Exclude<PlanId, "free">, billing: Billing, founding: boolean) {
  const p = PLANS.find((x) => x.id === plan)!;
  const dollars = founding ? p.founding[billing] : p.regular![billing];
  return Math.round(dollars * 100);
}

/** One Stripe product per paid plan, created on first use with a fixed id. */
async function ensureProduct(plan: Exclude<PlanId, "free">) {
  const id = `presence_${plan}`;
  try {
    return (await stripe().products.retrieve(id)).id;
  } catch {
    const name = PLANS.find((x) => x.id === plan)!.name;
    return (await stripe().products.create({ id, name: `Presence ${name}` })).id;
  }
}

async function ensureCustomer(user: User) {
  if (user.stripe_customer_id) return user.stripe_customer_id;
  const c = await stripe().customers.create({ email: user.email, name: user.name || undefined, metadata: { userId: user.id } });
  await q("UPDATE users SET stripe_customer_id = $2 WHERE id = $1", [user.id, c.id]);
  return c.id;
}

/** Start a subscription (Checkout) — or switch an existing one to the new plan. */
export async function startCheckout(user: User, plan: PlanId, billing: Billing): Promise<{ url: string }> {
  if (plan === "free") fail(400, "Free doesn't need checkout.");
  if (user.plan === plan) fail(400, `You're already on ${plan === "pro" ? "Pro" : "Executive"}.`);
  // Founding members keep founding pricing when they switch plans.
  const founding = user.founding_member || (await foundingStatus()).open;
  const product = await ensureProduct(plan);
  const recurring = { interval: billing === "monthly" ? ("month" as const) : ("year" as const) };
  const metadata = { userId: user.id, plan, billing, founding: String(founding) };

  // Existing active subscription: change its price in place (prorated).
  if (user.stripe_subscription_id && ["active", "trialing", "past_due"].includes(user.subscription_status ?? "")) {
    const sub = await stripe().subscriptions.retrieve(user.stripe_subscription_id);
    await stripe().subscriptions.update(sub.id, {
      items: [{ id: sub.items.data[0].id, price_data: { currency: "usd", product, recurring, unit_amount: priceCents(plan, billing, founding) } }],
      proration_behavior: "create_prorations",
      metadata,
    });
    return { url: `${appUrl()}/account?changed=${plan}` };
  }

  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer: await ensureCustomer(user),
    client_reference_id: user.id,
    line_items: [{ quantity: 1, price_data: { currency: "usd", product, recurring, unit_amount: priceCents(plan, billing, founding) } }],
    subscription_data: { metadata },
    metadata,
    allow_promotion_codes: true,
    success_url: `${appUrl()}/account?checkout=success`,
    cancel_url: `${appUrl()}/#pricing`,
  });
  if (!session.url) fail(502, "Couldn't open checkout. Please try again.");
  return { url: session.url };
}

export async function portalUrl(user: User) {
  if (!user.stripe_customer_id) fail(400, "No billing account yet.");
  const s = await stripe().billingPortal.sessions.create({ customer: user.stripe_customer_id, return_url: `${appUrl()}/account` });
  return s.url;
}

const ACTIVE = new Set(["active", "trialing", "past_due"]);

/** Apply a verified webhook event. Idempotent: each event id is processed once. */
export async function applyStripeEvent(event: Stripe.Event) {
  const fresh = await q1("INSERT INTO stripe_events (id, type) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id", [event.id, event.type]);
  if (!fresh) return "duplicate";

  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    const userId = s.metadata?.userId ?? s.client_reference_id;
    const plan = s.metadata?.plan;
    if (!userId || !isPlanId(plan)) return "ignored";
    await q(
      `UPDATE users SET plan = $2, stripe_customer_id = COALESCE($3, stripe_customer_id),
              stripe_subscription_id = COALESCE($4, stripe_subscription_id), subscription_status = 'active',
              founding_member = founding_member OR $5
       WHERE id = $1`,
      [userId, plan, typeof s.customer === "string" ? s.customer : null, typeof s.subscription === "string" ? s.subscription : null, s.metadata?.founding === "true"],
    );
    return "applied";
  }

  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted" || event.type === "customer.subscription.created") {
    const sub = event.data.object as Stripe.Subscription;
    const userId = sub.metadata?.userId;
    const status = event.type === "customer.subscription.deleted" ? "canceled" : sub.status;
    const plan = ACTIVE.has(status) && isPlanId(sub.metadata?.plan) ? sub.metadata.plan : "free";
    const where = userId ? "id = $1" : "stripe_subscription_id = $4";
    await q(
      `UPDATE users SET plan = $2, subscription_status = $3,
              stripe_subscription_id = CASE WHEN $3 = 'canceled' THEN NULL ELSE $4 END,
              -- Founding price is locked only while subscribed: cancelling gives up the seat.
              founding_member = CASE WHEN $3 = 'canceled' THEN false ELSE founding_member END
       WHERE ${where}`,
      [userId ?? null, plan, status, sub.id],
    );
    return "applied";
  }
  return "ignored";
}
