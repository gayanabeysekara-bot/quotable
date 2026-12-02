import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listJobs } from "@/lib/jobs";
import { PALETTES } from "@/lib/palettes";
import { TEMPLATES } from "@/lib/templates";

export const metadata = { title: "Library — Presence by Wellnox Studio" };

export default function Library() {
  return (
    <div className="wrap">
      <header className="hero">
        <div className="brand-row">
          <Link href="/" className="brand-name" style={{ textDecoration: "none" }}>Presence</Link>
          <span className="brand-by">by Wellnox Studio · a Wellnox Co studio</span>
        </div>
      </header>
      <section className="block" style={{ paddingTop: 10 }}>
        <div className="sec-head">
          <span className="no green">Library</span>
          <h2>Your videos</h2>
        </div>
        <p className="sec-sub">Every render, newest first. Download the 16:9 cut for LinkedIn and YouTube, the 9:16 cut for Shorts and Reels.</p>
        <Suspense fallback={<p className="sec-sub">Loading your videos…</p>}>
          <Jobs />
        </Suspense>
      </section>
    </div>
  );
}

async function Jobs() {
  await connection();
  const jobs = await listJobs("local-dev-user");
  return (
    <>
        {jobs.length === 0 && (
          <p className="sec-sub">
            No videos yet. <Link href="/#studio">Open the studio</Link> and hit Generate.
          </p>
        )}
        <div className="reasons">
          {jobs.map((j) => (
            <div key={j.id} className="panel">
              <h3 style={{ wordBreak: "break-all" }}>{j.fileName}</h3>
              <p className="hint" style={{ margin: "4px 0 12px" }}>
                {new Date(j.createdAt).toLocaleString("en-GB")} · {PALETTES[j.palette]?.label} ·{" "}
                {TEMPLATES.find((t) => t.id === j.template)?.label} · {j.questionnaire.name || "You"}
              </p>
              <span className={"chip" + (j.status === "failed" ? " orange" : "")}>
                <span className="dot" /> {j.status}
                {j.status === "rendering" ? ` · ${j.progress}%` : ""}
              </span>
              {j.status === "failed" && j.error && <p className="render-error" style={{ marginTop: 10 }}>{j.error}</p>}
              {j.status === "done" && j.outputs && (
                <>
                  <video
                    src={j.outputs.wideUrl + "&inline=1"}
                    controls
                    preload="metadata"
                    style={{ width: "100%", marginTop: 14, border: "2px solid var(--ink)", borderRadius: 12 }}
                  />
                  <div className="generate-row" style={{ marginTop: 12 }}>
                    <a className="btn accent" href={j.outputs.wideUrl}>⬇ 16:9</a>
                    <a className="btn" href={j.outputs.verticalUrl}>⬇ 9:16</a>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
    </>
  );
}
