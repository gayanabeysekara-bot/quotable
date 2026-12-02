"use client";
import Link from "next/link";
import { PLAN_NAMES } from "@/lib/plans";
import type { Me } from "@/lib/client";

export function SiteHeader({ me, compact }: { me: Me | null; compact?: boolean }) {
  const user = me?.user;
  return (
    <nav className={"site-nav" + (compact ? " compact" : "")} aria-label="Main">
      <Link href="/" className="brand-name" style={{ textDecoration: "none" }}>
        Presence
      </Link>
      <span className="brand-by">{compact ? "by Wellnox Studio" : "by Wellnox Studio · a Wellnox Co studio"}</span>
      <span className="spacer" />
      <Link href="/#pricing" className="nav-link">
        Pricing
      </Link>
      {me == null ? null : user ? (
        <>
          <Link href="/library" className="nav-link">
            Library
          </Link>
          <Link href="/account" className="nav-account">
            <span className="nav-plan">{PLAN_NAMES[user.plan]}</span>
            {user.name || user.email}
          </Link>
        </>
      ) : (
        <>
          <Link href="/login" className="nav-link">
            Log in
          </Link>
          <Link href="/signup" className="btn accent nav-cta">
            Start free
          </Link>
        </>
      )}
    </nav>
  );
}
