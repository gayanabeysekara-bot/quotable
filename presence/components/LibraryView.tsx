"use client";

// Library: the user's renders, newest first, with players and both downloads.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SiteHeader } from "./SiteHeader";
import { api, useMe } from "@/lib/client";
import { PALETTES, type PaletteId } from "@/lib/palettes";
import { TEMPLATES } from "@/lib/templates";
import type { PublicJob } from "@/lib/jobs";

export function LibraryView() {
  const router = useRouter();
  const { me } = useMe();
  const [jobs, setJobs] = useState<PublicJob[] | null>(null);

  useEffect(() => {
    if (me && !me.user) router.replace("/login?next=/library");
  }, [me, router]);

  // Load, and keep polling while something is rendering.
  useEffect(() => {
    if (!me?.user) return;
    let live = true;
    let t: ReturnType<typeof setTimeout>;
    const load = async () => {
      const list = await api<PublicJob[]>("/api/library").catch(() => null);
      if (!live) return;
      if (list) setJobs(list);
      if (list?.some((j) => j.status === "queued" || j.status === "rendering")) t = setTimeout(load, 2500);
    };
    load();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [me?.user]);

  return (
    <div className="wrap">
      <SiteHeader me={me} compact />
      <section className="block" style={{ paddingTop: 16 }}>
        <div className="sec-head">
          <span className="no green">Library</span>
          <h2>Your videos</h2>
        </div>
        <p className="sec-sub">
          Every render, newest first. Download the 16:9 cut for LinkedIn and YouTube, the 9:16 cut for Shorts and Reels.
          {me?.user?.plan === "free" && " Free videos are kept for 7 days."}
        </p>
        {jobs === null && <p className="sec-sub">Loading…</p>}
        {jobs?.length === 0 && (
          <p className="sec-sub">
            No videos yet. <Link href="/#studio">Open the studio</Link> and hit Generate.
          </p>
        )}
        <div className="reasons">
          {jobs?.map((j) => (
            <div key={j.id} className="panel">
              <h3 style={{ wordBreak: "break-all" }}>{j.fileName}</h3>
              <p className="hint" style={{ margin: "4px 0 12px" }}>
                {new Date(j.createdAt).toLocaleString("en-GB")} · {PALETTES[j.palette as PaletteId]?.label} ·{" "}
                {TEMPLATES.find((t) => t.id === j.template)?.label} · {j.mode === "enhanced" ? "Mode B" : "Faceless"}
              </p>
              <span className={"chip" + (j.status === "failed" || j.status === "expired" ? " orange" : "")}>
                <span className="dot" /> {j.status === "rendering" ? `rendering · ${j.progress}%` : j.status}
              </span>
              {j.status === "rendering" && <p className="hint" style={{ marginTop: 10 }}>{j.progressStep}</p>}
              {j.status === "failed" && j.error && <p className="render-error" style={{ marginTop: 10 }}>{j.error}</p>}
              {j.status === "expired" && <p className="hint" style={{ marginTop: 10 }}>Expired after 7 days. Upgrade to keep every video.</p>}
              {j.notes.map((n) => (
                <p key={n} className="hint" style={{ marginTop: 10 }}>
                  ⚠ {n}
                </p>
              ))}
              {j.status === "done" && j.outputs && (
                <>
                  <video
                    src={j.outputs.wideUrl + "&inline=1"}
                    controls
                    preload="metadata"
                    style={{ width: "100%", marginTop: 14, border: "2px solid var(--ink)", borderRadius: 12, background: "#000" }}
                  />
                  <div className="generate-row" style={{ marginTop: 12 }}>
                    <a className="btn accent" href={j.outputs.wideUrl}>
                      ⬇ 16:9
                    </a>
                    <a className="btn" href={j.outputs.verticalUrl}>
                      ⬇ 9:16
                    </a>
                    {j.expiresAt && <span className="note">Kept until {new Date(j.expiresAt).toLocaleDateString("en-GB")}</span>}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
