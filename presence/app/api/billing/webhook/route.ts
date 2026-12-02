// Stripe webhook. Point Stripe at https://<your-domain>/api/billing/webhook and subscribe to:
// checkout.session.completed, customer.subscription.created/updated/deleted.
import { applyStripeEvent, stripe } from "@/lib/billing";
import { fail, handle } from "@/lib/http";

export const POST = handle(async (request: Request) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) fail(503, "Webhook not configured");
  const sig = request.headers.get("stripe-signature");
  if (!sig) fail(400, "Missing signature");
  let event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), sig, secret);
  } catch {
    fail(400, "Invalid signature");
  }
  return Response.json({ received: true, result: await applyStripeEvent(event) });
});
