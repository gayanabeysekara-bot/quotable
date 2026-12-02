"use client";

// Pricing with Founding Member launch prices.
// With Stripe switched on, paid plans go to checkout; without it, they join a waitlist.
import Link from "next/link";
import { useState } from "react";
import { api, ApiError, type Me } from "@/lib/client";
import { useSiteMode } from "@/lib/site-mode";
import { FOUNDING_OFFER, PLANS, type Billing, type Plan, type PlanId } from "@/lib/plans";

export function Pricing({ me }: { me: Me | null }) {
  const [billing, setBilling] = useState<Billing>("monthly");
  // Founding prices while the offer is open, and always for existing founding members.
  const founding = (me?.billing.founding.open ?? true) || Boolean(me?.user?.foundingMember);

  return (
    <section className="block" id="pricing">
      <div className="sec-head">
        <span className="no green">Pricing</span>
        <h2>{founding ? "Founding Member prices" : "Simple pricing"}</h2>
      </div>
      <p className="sec-sub">
        {founding ? (
          <>
            Join in the first {FOUNDING_OFFER.days} days, or as one of the first {FOUNDING_OFFER.seats} members, and your price is locked for
            life — for as long as you stay subscribed. Start free, no card needed.
            {me?.billing.enabled && me.billing.founding.open && ` ${me.billing.founding.seatsLeft} founding seats left.`}
          </>
        ) : (
          "Start free, no card needed. Upgrade when Presence becomes part of your week."
        )}
      </p>
      <div className="billing-toggle" role="group" aria-label="Billing period">
        <button className={billing === "monthly" ? "on" : ""} aria-pressed={billing === "monthly"} onClick={() => setBilling("monthly")}>
          Monthly
        </button>
        <button className={billing === "yearly" ? "on" : ""} aria-pressed={billing === "yearly"} onClick={() => setBilling("yearly")}>
          Yearly · 2 months free
        </button>
      </div>
      <div className="plans">
        {PLANS.map((p) => (
          <PlanCard key={p.id} plan={p} billing={billing} founding={founding} me={me} />
        ))}
      </div>
      <p className="plans-note">
        Prices in USD. {founding && "Founding prices apply for as long as your subscription stays active. "}
        {me?.billing.enabled
          ? "Cancel any time from your account. Payments are handled by Stripe."
          : "Paid plans open soon — join the waitlist and we'll hold your founding price."}
      </p>
    </section>
  );
}

function PlanCard({ plan, billing, founding, me }: { plan: Plan; billing: Billing; founding: boolean; me: Me | null }) {
  const unit = billing === "monthly" ? "/mo" : "/yr";
  const price = plan.regular && !founding ? plan.regular[billing] : plan.founding[billing];
  const regular = founding ? plan.regular?.[billing] : undefined;
  const perMonth = billing === "yearly" && price > 0 ? (price / 12).toFixed(2) : null;
  const current = me?.user?.plan === plan.id;

  return (
    <div className={"plan" + (plan.featured ? " featured" : "")}>
      <div className="plan-head">
        <h3>{plan.name}</h3>
        {current ? <span className="plan-badge">Your plan</span> : plan.featured && <span className="plan-badge">Most popular</span>}
        {plan.regular && founding && <span className="plan-badge founding">Founding Member</span>}
      </div>
      <p className="plan-tagline">{plan.tagline}</p>
      <div className="plan-price">
        {regular != null && (
          <s aria-label={`Regular price $${regular} ${unit}`}>
            ${regular}
          </s>
        )}
        <b>${price}</b>
        <span>{price === 0 ? "forever" : unit}</span>
      </div>
      <p className="plan-sub">
        {price === 0
          ? "No card needed."
          : perMonth
            ? `$${perMonth} a month, billed yearly.${founding ? " Locked for life." : ""}`
            : regular != null
              ? `Save ${Math.round((1 - price / regular) * 100)}% — locked for life.`
              : "Billed monthly. Cancel any time."}
      </p>
      <ul className="plan-features">
        {plan.features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <PlanAction plan={plan} billing={billing} me={me} current={current} />
    </div>
  );
}

function PlanAction({ plan, billing, me, current }: { plan: Plan; billing: Billing; me: Me | null; current: boolean }) {
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const btn = "btn " + (plan.featured ? "accent" : plan.id === "free" ? "" : "primary");
  const site = useSiteMode();
  if (site.static && plan.id === "free") {
    return (
      <a className={btn} href="#studio">
        Try the studio
      </a>
    );
  }

  if (current) {
    return (
      <Link className="btn ghost" href="/account">
        Manage your plan
      </Link>
    );
  }
  if (plan.id === "free") {
    if (me?.user) return <span className="plan-included">Included with every account</span>;
    return (
      <Link className={btn} href="/signup">
        Start free
      </Link>
    );
  }
  if (!me?.billing.enabled) return <Waitlist plan={plan.id} billing={billing} featured={plan.featured} />;
  if (!me.user) {
    const next = `/account?upgrade=${plan.id}&billing=${billing}`;
    return (
      <Link className={btn} href={`/signup?next=${encodeURIComponent(next)}`}>
        Choose {plan.name}
      </Link>
    );
  }
  return (
    <>
      <button
        className={btn}
        disabled={state.busy}
        onClick={async () => {
          setState({ busy: true });
          try {
            window.location.href = (await api<{ url: string }>("/api/billing/checkout", { body: { plan: plan.id, billing } })).url;
          } catch (e) {
            setState({ busy: false, error: e instanceof ApiError ? e.message : "Couldn't open checkout." });
          }
        }}
      >
        {state.busy ? "Opening checkout…" : `Choose ${plan.name}`}
      </button>
      {state.error && <p className="render-error">{state.error}</p>}
    </>
  );
}

function Waitlist({ plan, billing, featured }: { plan: PlanId; billing: Billing; featured?: boolean }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "done" | "error"; msg?: string }>({ kind: "idle" });
  const site = useSiteMode();

  // Static page where sign-ups can't be stored for this visitor: say so, never fake a sign-up.
  if (site.static && !site.submitWaitlist) {
    return (
      <p className="plan-done" role="status">
        Founding Member sign-ups open at launch. This price is held for the first {FOUNDING_OFFER.seats} members.
      </p>
    );
  }
  if (state.kind === "done") {
    return (
      <p className="plan-done" role="status">
        ✓ You&apos;re on the list. Your founding price is held for {email}.
      </p>
    );
  }
  if (!open) {
    return (
      <button className={"btn " + (featured ? "accent" : "primary")} onClick={() => setOpen(true)}>
        Join the waitlist
      </button>
    );
  }
  return (
    <form
      className="plan-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setState({ kind: "sending" });
        try {
          if (site.submitWaitlist) await site.submitWaitlist(email, plan, billing);
          else await api("/api/waitlist", { body: { email, plan, billing } });
          setState({ kind: "done" });
        } catch (err) {
          setState({ kind: "error", msg: err instanceof Error ? err.message : "Something went wrong." });
        }
      }}
    >
      <label htmlFor={`wl-${plan}`} className="sr-only">
        Work email
      </label>
      <input
        id={`wl-${plan}`}
        type="email"
        required
        autoFocus
        autoComplete="email"
        placeholder="you@company.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <button className={"btn " + (featured ? "accent" : "primary")} disabled={state.kind === "sending"}>
        {state.kind === "sending" ? "Saving…" : "Hold my price"}
      </button>
      {state.kind === "error" && <p className="render-error">{state.msg}</p>}
    </form>
  );
}
