// Who am I, what's my plan, how many videos are left, is checkout switched on.
import { currentUser } from "@/lib/auth";
import { billingEnabled, foundingStatus } from "@/lib/billing";
import { handle } from "@/lib/http";
import { quotaFor } from "@/lib/jobs";
import { PLAN_LIMITS } from "@/lib/plans";

export const GET = handle(async () => {
  const user = await currentUser();
  const founding = await foundingStatus();
  return Response.json({
    user: user
      ? {
          email: user.email,
          name: user.name,
          plan: user.plan,
          foundingMember: user.founding_member,
          subscriptionStatus: user.subscription_status,
          hasBilling: Boolean(user.stripe_customer_id),
          limits: PLAN_LIMITS[user.plan],
          quota: await quotaFor(user),
        }
      : null,
    billing: { enabled: billingEnabled(), founding },
  });
});
