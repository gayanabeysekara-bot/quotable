import Link from "next/link";
import type { ReactNode } from "react";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="wrap">
      <nav className="site-nav compact" aria-label="Main">
        <Link href="/" className="brand-name" style={{ textDecoration: "none" }}>
          Presence
        </Link>
        <span className="brand-by">by Wellnox Studio</span>
      </nav>
      <p className="tagline" style={{ marginTop: 6 }}>
        Be <mark className="tg-green">Presence</mark>. Be <mark className="tg-orange">Present</mark>. Be <mark className="tg-green">There</mark>.
      </p>
      <div className="auth-wrap">{children}</div>
    </div>
  );
}
