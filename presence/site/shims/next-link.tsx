// Static page stand-in for next/link: a plain anchor. "/#x" → "#x" (same page).
import type { AnchorHTMLAttributes } from "react";

export default function Link({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href.startsWith("/#") ? href.slice(1) : href} {...rest} />;
}
