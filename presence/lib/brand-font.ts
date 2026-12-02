"use client";
// Loads an uploaded brand font into the page for the live preview.
// (The render worker loads the same file inside Remotion — see remotion/PresenceComposition.tsx.)
import { useEffect, useState } from "react";

export const BRAND_FONT_FAMILY_WEB = "PresenceBrandFont";

export function useWebFont(family: string, url: string | null | undefined) {
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const face = new FontFace(family, `url("${url}")`);
    face
      .load()
      .then((f) => {
        document.fonts.add(f);
        if (live) setLoaded(url);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [family, url]);
  return url && loaded === url ? family : null;
}
