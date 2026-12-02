"use client";

// Account: plan + allowance, upgrade / billing, saved brand (incl. logo + font), log out.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SiteHeader } from "./SiteHeader";
import { PalettePicker } from "./PalettePicker";
import { TemplatePicker } from "./TemplatePicker";
import { api, ApiError, uploadFile, useMe, type UploadedMedia } from "@/lib/client";
import { PLANS, PLAN_LIMITS, PLAN_NAMES, type Billing, type PlanId } from "@/lib/plans";
import type { PaletteId } from "@/lib/palettes";
import type { TemplateId } from "@/lib/templates";

type Brand = { name: string; role: string; palette: PaletteId; template: TemplateId; logo: UploadedMedia | null; font: UploadedMedia | null };

export function AccountView() {
  const router = useRouter();
  const params = useSearchParams();
  const { me, refresh } = useMe();
  const [brand, setBrand] = useState<Brand | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const autoUpgrade = useRef(false);

  useEffect(() => {
    if (me && !me.user) router.replace("/login?next=/account");
  }, [me, router]);

  useEffect(() => {
    if (!me?.user) return;
    api<{ brand: Brand }>("/api/brand").then((r) => setBrand(r.brand));
  }, [me?.user]);

  // After checkout the webhook updates the plan a moment later: poll briefly.
  useEffect(() => {
    if (params.get("checkout") !== "success") return;
    let n = 0;
    const t = setInterval(() => {
      refresh();
      if (++n > 10) clearInterval(t);
    }, 2000);
    return () => clearInterval(t);
  }, [params, refresh]);

  async function upgrade(plan: PlanId, billing: Billing) {
    setBusy(`upgrade-${plan}`);
    setMsg(null);
    try {
      const { url } = await api<{ url: string }>("/api/billing/checkout", { body: { plan, billing } });
      window.location.href = url;
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't open checkout." });
      setBusy(null);
    }
  }

  // Arriving from the pricing section with ?upgrade=pro&billing=yearly.
  useEffect(() => {
    const plan = params.get("upgrade");
    if (autoUpgrade.current || !me?.user || !me.billing.enabled) return;
    if ((plan === "pro" || plan === "executive") && me.user.plan !== plan) {
      autoUpgrade.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off redirect to checkout
      upgrade(plan, params.get("billing") === "yearly" ? "yearly" : "monthly");
    }
  }, [me, params]);

  if (!me?.user || !brand) {
    return (
      <div className="wrap">
        <SiteHeader me={me} compact />
        <p className="sec-sub">Loading your account…</p>
      </div>
    );
  }
  const user = me.user;
  const limits = PLAN_LIMITS[user.plan];
  const pct = Math.min(100, (user.quota.used / user.quota.limit) * 100);

  async function uploadAsset(kind: "logo" | "font", file: File) {
    setBusy(kind);
    setMsg(null);
    try {
      const media = await uploadFile(kind, file);
      setBrand((b) => (b ? { ...b, [kind]: media } : b));
      setMsg({ kind: "ok", text: `${kind === "logo" ? "Logo" : "Font"} uploaded. Save your brand to use it.` });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof Error ? `${file.name}: ${e.message}` : "Upload failed." });
    } finally {
      setBusy(null);
    }
  }

  async function saveBrand() {
    if (!brand) return;
    setBusy("brand");
    setMsg(null);
    try {
      const r = await api<{ brand: Brand }>("/api/brand", {
        method: "PUT",
        body: { name: brand.name, role: brand.role, palette: brand.palette, template: brand.template, logoId: brand.logo?.id ?? null, fontId: brand.font?.id ?? null },
      });
      setBrand(r.brand);
      setMsg({ kind: "ok", text: "Brand saved. Every new video uses it." });
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't save." });
    } finally {
      setBusy(null);
    }
  }

  const higher = PLANS.filter((p) => p.id !== "free" && PLAN_LIMITS[p.id].priority > limits.priority);

  return (
    <div className="wrap">
      <SiteHeader me={me} compact />
      <section className="block" style={{ paddingTop: 16 }}>
        <div className="sec-head">
          <span className="no green">Account</span>
          <h2>{user.name ? `${user.name}'s studio` : "Your studio"}</h2>
        </div>
        {!msg && params.get("checkout") === "success" && (
          <p className="notice ok" role="status">
            Payment received. Thank you — {user.plan === "free" ? "your plan is being switched on…" : `you're on ${PLAN_NAMES[user.plan]}.`}
          </p>
        )}
        {msg && (
          <p className={msg.kind === "ok" ? "notice ok" : "notice error"} role={msg.kind === "error" ? "alert" : "status"}>
            {msg.text}
          </p>
        )}

        <div className="account-grid">
          <div className="panel">
            <h3>Your plan</h3>
            <div className="plan-current">
              <b>{PLAN_NAMES[user.plan]}</b>
              {user.foundingMember && <span className="plan-badge founding">Founding Member</span>}
            </div>
            <p className="hint" style={{ margin: "10px 0 6px" }}>
              {user.quota.used} of {user.quota.limit} videos used this month · resets on the 1st
            </p>
            <div className="quota-bar" aria-hidden="true">
              <i style={{ width: `${pct}%` }} />
            </div>
            <ul className="plan-features" style={{ marginTop: 16 }}>
              {PLANS.find((p) => p.id === user.plan)!.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <div className="generate-row" style={{ marginTop: 0 }}>
              {me.billing.enabled &&
                higher.map((p) => (
                  <button key={p.id} className={"btn " + (p.featured ? "accent" : "primary")} disabled={busy != null} onClick={() => upgrade(p.id, "monthly")}>
                    {busy === `upgrade-${p.id}` ? "Opening checkout…" : `Upgrade to ${p.name} · $${(user.foundingMember || me.billing.founding.open ? p.founding : p.regular!).monthly}/mo`}
                  </button>
                ))}
              {!me.billing.enabled && higher.length > 0 && (
                <Link className="btn accent" href="/#pricing">
                  See paid plans
                </Link>
              )}
              {user.hasBilling && (
                <button
                  className="btn ghost"
                  disabled={busy != null}
                  onClick={async () => {
                    setBusy("portal");
                    try {
                      window.location.href = (await api<{ url: string }>("/api/billing/portal", { body: {} })).url;
                    } catch (e) {
                      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : "Couldn't open billing." });
                      setBusy(null);
                    }
                  }}
                >
                  Manage billing
                </button>
              )}
            </div>
          </div>

          <div className="panel">
            <h3>Your brand</h3>
            <p className="hint">Saved once, applied to every video. The studio loads it when you log in.</p>
            <div className="field">
              <label htmlFor="bName">Name</label>
              <input id="bName" value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="bRole">Role</label>
              <input id="bRole" value={brand.role} onChange={(e) => setBrand({ ...brand, role: e.target.value })} />
            </div>
            <PalettePicker value={brand.palette} onChange={(palette) => setBrand({ ...brand, palette })} />
            <div style={{ height: 12 }} />
            <TemplatePicker value={brand.template} onChange={(template) => setBrand({ ...brand, template })} />

            <div className="uploads" style={{ marginTop: 16 }}>
              <AssetTile
                label="Logo"
                hint="PNG, JPG or WebP · replaces the black bar, top-left"
                allowed={limits.uploads.logo}
                need="Pro"
                accept="image/png,image/jpeg,image/webp"
                media={brand.logo}
                busy={busy === "logo"}
                onPick={(f) => uploadAsset("logo", f)}
                onClear={() => setBrand({ ...brand, logo: null })}
              />
              <AssetTile
                label="Brand font"
                hint="WOFF2, WOFF, TTF or OTF · used for headlines"
                allowed={limits.uploads.font}
                need="Executive"
                accept=".woff2,.woff,.ttf,.otf"
                media={brand.font}
                busy={busy === "font"}
                onPick={(f) => uploadAsset("font", f)}
                onClear={() => setBrand({ ...brand, font: null })}
              />
            </div>
            <div className="generate-row">
              <button className="btn accent" onClick={saveBrand} disabled={busy != null}>
                {busy === "brand" ? "Saving…" : "Save brand"}
              </button>
              <Link href="/#studio" className="btn ghost">
                Open the studio
              </Link>
            </div>
          </div>
        </div>

        <div className="generate-row" style={{ marginTop: 28 }}>
          <span className="hint" style={{ margin: 0 }}>
            Signed in as {user.email}
          </span>
          <button
            className="btn ghost"
            onClick={async () => {
              await api("/api/auth/logout", { body: {} });
              router.push("/");
              router.refresh();
            }}
          >
            Log out
          </button>
        </div>
      </section>
    </div>
  );
}

function AssetTile(props: {
  label: string;
  hint: string;
  allowed: boolean;
  need: string;
  accept: string;
  media: UploadedMedia | null;
  busy: boolean;
  onPick: (f: File) => void;
  onClear: () => void;
}) {
  if (!props.allowed) {
    return (
      <Link href="/#pricing" className="drop locked">
        <b>{props.label}</b>
        {props.hint}
        <span className="lock">Part of {props.need}</span>
      </Link>
    );
  }
  return (
    <label className={"drop" + (props.media ? " on" : "")}>
      <b>{props.label}</b>
      {props.hint}
      <input type="file" accept={props.accept} onChange={(e) => e.target.files?.[0] && props.onPick(e.target.files[0])} />
      {props.busy && <span className="picked">Uploading…</span>}
      {props.media && !props.busy && (
        <span className="picked">
          {props.media.fileName}{" "}
          <button
            type="button"
            className="link-btn"
            onClick={(e) => {
              e.preventDefault();
              props.onClear();
            }}
          >
            remove
          </button>
        </span>
      )}
    </label>
  );
}
