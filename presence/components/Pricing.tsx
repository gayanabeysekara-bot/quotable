"use client";

// Pricing with Founding Member launch prices. Paid plans join a waitlist until
// payments are switched on (01-PRD.md §9).
import { useState } from "react";
import { FOUNDING_OFFER, PLANS, type Billing, type Plan, type PlanId } from "@/lib/plans";

export function Pricing({ onStartFree }: { onStartFree: () => void }) {
  const [billing, setBilling] = useState<Billing>("monthly");
  return (
    <section className="block" id="pricing">
      <div className="sec-head">
        <span className="no green">Pricing</span>
        <h2>Founding Member prices</h2>
      </div>
      <p className="sec-sub">
        Join in the first {FOUNDING_OFFER.days} days, or as one of the first {FOUNDING_OFFER.seats} members, and your price is locked for
        life — for as long as you stay subscribed. Start free, no card needed.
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
          <PlanCard key={p.id} plan={p} billing={billing} onStartFree={onStartFree} />
        ))}
      </div>
      <p className="plans-note">
        Prices in USD. Founding prices apply for as long as your subscription stays active. Paid plans open soon — join the waitlist and
        we&apos;ll hold your founding price.
      </p>
    </section>
  );
}

function PlanCard({ plan, billing, onStartFree }: { plan: Plan; billing: Billing; onStartFree: () => void }) {
  const unit = billing === "monthly" ? "/mo" : "/yr";
  const price = plan.founding[billing];
  const regular = plan.regular?.[billing];
  const perMonth = billing === "yearly" && price > 0 ? (price / 12).toFixed(2) : null;

  return (
    <div className={"plan" + (plan.featured ? " featured" : "")}>
      <div className="plan-head">
        <h3>{plan.name}</h3>
        {plan.featured && <span className="plan-badge">Most popular</span>}
        {plan.regular && <span className="plan-badge founding">Founding Member</span>}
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
            ? `$${perMonth} a month, billed yearly. Locked for life.`
            : `Save ${Math.round((1 - price / (regular ?? price)) * 100)}% — locked for life.`}
      </p>
      <ul className="plan-features">
        {plan.features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      {plan.id === "free" ? (
        <button className="btn" onClick={onStartFree}>
          Start free
        </button>
      ) : (
        <Waitlist plan={plan.id} billing={billing} featured={plan.featured} />
      )}
    </div>
  );
}

function Waitlist({ plan, billing, featured }: { plan: PlanId; billing: Billing; featured?: boolean }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "done" | "error"; msg?: string }>({ kind: "idle" });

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
          const res = await fetch("/api/waitlist", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, plan, billing }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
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
