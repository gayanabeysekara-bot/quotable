"use client";

// Landing page + studio. Owns palette / template / questionnaire / media / render state
// and wires them to the film player. Logged-out visitors can play with everything;
// Generate asks them to start a free account first (their answers are kept).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerHandle } from "./Player";
import { StudioForm } from "./StudioForm";
import { Pricing } from "./Pricing";
import { SiteHeader } from "./SiteHeader";
import { MediaTiles, type LocalMedia } from "./MediaTiles";
import { api, ApiError, uploadFile, useMe } from "@/lib/client";
import { useSiteMode } from "@/lib/site-mode";
import { BRAND_FONT_FAMILY_WEB, useWebFont } from "@/lib/brand-font";
import { buildScenes, fileNameFor, LAUNCH_DEFAULTS, REASONS, RENDER_STEPS, type Questionnaire } from "@/lib/script";
import { PALETTES, isPaletteId, paletteVars, type PaletteId } from "@/lib/palettes";
import { MAX_PHOTOS, PLAN_LIMITS, PLAN_NAMES, type UploadKind } from "@/lib/plans";
import { isTemplateId, type Format, type TemplateId } from "@/lib/templates";
import type { PublicJob } from "@/lib/jobs";

type RenderState =
  | { phase: "idle" }
  | { phase: "running"; job?: PublicJob; waitingSince: number }
  | { phase: "done"; job: PublicJob }
  | { phase: "error"; message: string; action?: { label: string; href: string } };

const DRAFT_KEY = "presence-draft";
type Draft = { answers: Questionnaire; palette: PaletteId; template: TemplateId };

export function PresenceApp() {
  const router = useRouter();
  const site = useSiteMode();
  const { me, refresh } = useMe(!site.static);
  const user = me?.user ?? null;
  const limits = PLAN_LIMITS[user?.plan ?? "free"];

  const [palette, setPalette] = useState<PaletteId>("green");
  const [template, setTemplate] = useState<TemplateId>("kinetic");
  const [format, setFormat] = useState<Format>("wide");
  const [answers, setAnswers] = useState<Questionnaire>(LAUNCH_DEFAULTS);
  const [render, setRender] = useState<RenderState>({ phase: "idle" });
  const [photos, setPhotos] = useState<LocalMedia[]>([]);
  const [clip, setClip] = useState<LocalMedia | null>(null);
  const [brandAssets, setBrandAssets] = useState<{ logoUrl: string | null; fontUrl: string | null }>({ logoUrl: null, fontUrl: null });
  const player = useRef<PlayerHandle>(null);
  const playerSection = useRef<HTMLElement>(null);
  const loadedBrand = useRef(false);

  const scenes = useMemo(() => buildScenes(answers), [answers]);
  const fileName = useMemo(() => fileNameFor(answers.topic), [answers.topic]);
  const headlineFont = useWebFont(BRAND_FONT_FAMILY_WEB, limits.uploads.font ? brandAssets.fontUrl : null);

  // Palette restyles the whole page live (hero, film, reason cards, CTA).
  useEffect(() => {
    const vars = paletteVars(PALETTES[palette]);
    for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
  }, [palette]);

  // On login: a draft from before sign-up wins; otherwise load the saved brand.
  useEffect(() => {
    if (!user || loadedBrand.current) return;
    loadedBrand.current = true;
    let draft: Draft | null = null;
    try {
      draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null");
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {}
    api<{ brand: { name: string; role: string; palette: string; template: string; logo: { url: string } | null; font: { url: string } | null } | null }>("/api/brand")
      .then(({ brand }) => {
        if (brand) setBrandAssets({ logoUrl: brand.logo?.url ?? null, fontUrl: brand.font?.url ?? null });
        if (draft) {
          setAnswers(draft.answers);
          if (isPaletteId(draft.palette)) setPalette(draft.palette);
          if (isTemplateId(draft.template)) setTemplate(draft.template);
        } else if (brand) {
          setAnswers((a) => ({ ...a, name: brand.name || a.name, role: brand.role || a.role }));
          if (isPaletteId(brand.palette)) setPalette(brand.palette);
          if (isTemplateId(brand.template)) setTemplate(brand.template);
        }
      })
      .catch(() => {});
  }, [user]);

  const watchFilm = (scene = 0) => {
    playerSection.current?.scrollIntoView({ behavior: "smooth" });
    player.current?.goTo(scene);
    player.current?.play();
  };

  // ---- Uploads (straight to storage) ----
  async function startUpload(kind: UploadKind, file: File, set: (fn: (m: LocalMedia) => LocalMedia) => void) {
    try {
      const media = await uploadFile(kind, file, (progress) => set((m) => ({ ...m, progress })));
      set((m) => ({ ...m, id: media.id, progress: 100 }));
    } catch (e) {
      set((m) => ({ ...m, error: e instanceof Error ? e.message : "Upload failed" }));
    }
  }
  const newItem = (kind: UploadKind, file: File): LocalMedia => ({
    key: `${kind}-${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
    kind,
    fileName: file.name,
    previewUrl: URL.createObjectURL(file),
    progress: 0,
  });
  function addPhotos(files: File[]) {
    const room = MAX_PHOTOS - photos.length;
    const items = files.slice(0, room).map((f) => newItem("photo", f));
    setPhotos((p) => [...p, ...items]);
    items.forEach((item, i) =>
      startUpload("photo", files[i], (fn) => setPhotos((p) => p.map((m) => (m.key === item.key ? fn(m) : m)))),
    );
  }
  function setClipFile(file: File) {
    const item = newItem("clip", file);
    setClip(item);
    startUpload("clip", file, (fn) => setClip((c) => (c && c.key === item.key ? fn(c) : c)));
  }
  function removeMedia(key: string) {
    setPhotos((p) => p.filter((m) => m.key !== key));
    setClip((c) => (c?.key === key ? null : c));
  }

  // ---- Generate: create a real render job, poll it, then show downloads ----
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (poll.current) clearTimeout(poll.current);
  }, []);

  function follow(jobId: string) {
    const started = Date.now();
    const tick = async () => {
      try {
        const job = await api<PublicJob>(`/api/renders/${jobId}`);
        if (job.status === "done") {
          setRender({ phase: "done", job });
          refresh();
          player.current?.goTo(0);
          player.current?.play();
          return;
        }
        if (job.status === "failed") {
          setRender({ phase: "error", message: job.error ?? "The render failed." });
          return;
        }
        setRender({ phase: "running", job, waitingSince: started });
      } catch (e) {
        setRender({ phase: "error", message: e instanceof Error ? e.message : "Lost connection to the render." });
        return;
      }
      poll.current = setTimeout(tick, 1000);
    };
    tick();
  }

  /** Static page: no server, so play the render steps, then roll the film. */
  function simulateRender() {
    player.current?.pause();
    player.current?.goTo(0);
    playerSection.current?.scrollIntoView({ behavior: "smooth" });
    const t0 = Date.now();
    const total = 2600;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / total);
      const job = {
        id: "preview",
        status: "rendering",
        progress: Math.round(p * 100),
        progressStep: RENDER_STEPS[Math.min(RENDER_STEPS.length - 1, Math.floor(p * RENDER_STEPS.length))],
      } as PublicJob;
      setRender({ phase: "running", job, waitingSince: t0 });
      if (p < 1) requestAnimationFrame(tick);
      else
        setTimeout(() => {
          setRender({ phase: "idle" });
          player.current?.goTo(0);
          player.current?.play();
        }, 350);
    };
    tick();
  }

  async function generate() {
    if (site.static) return simulateRender();
    if (!user) {
      // Keep their answers through sign-up, then bring them back to the studio.
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ answers, palette, template } satisfies Draft));
      router.push("/signup?next=/%23studio");
      return;
    }
    if ([...photos, ...(clip ? [clip] : [])].some((m) => !m.id && !m.error)) {
      setRender({ phase: "error", message: "Your uploads are still in progress. Give them a moment, then hit Generate again." });
      return;
    }
    player.current?.pause();
    player.current?.goTo(0);
    playerSection.current?.scrollIntoView({ behavior: "smooth" });
    setRender({ phase: "running", waitingSince: Date.now() });
    try {
      const { jobId } = await api<{ jobId: string }>("/api/renders", {
        body: {
          projectId: "launch-film",
          palette,
          template,
          questionnaire: answers,
          photoIds: photos.filter((m) => m.id).map((m) => m.id),
          clipId: clip?.id ?? null,
        },
      });
      follow(jobId);
    } catch (e) {
      if (e instanceof ApiError && e.data.code === "busy" && typeof e.data.jobId === "string") return follow(e.data.jobId);
      const upgrade = e instanceof ApiError && (e.data.code === "quota" || e.data.code === "upgrade_required") && typeof e.data.plan === "string";
      setRender({
        phase: "error",
        message: e instanceof Error ? e.message : "Could not start the render.",
        action: upgrade ? { label: `See ${PLAN_NAMES[e.data.plan as "pro"]}`, href: "/#pricing" } : undefined,
      });
    }
  }

  const overlay =
    render.phase === "running" || render.phase === "error" ? (
      <RenderOverlay state={render} onRetry={generate} onClose={() => setRender({ phase: "idle" })} preview={site.static} />
    ) : null;

  const footer =
    render.phase === "done" && render.job.outputs ? (
      <div className="downloads">
        <b>Your video is ready:</b>
        <a className="btn accent" href={render.job.outputs.wideUrl}>
          ⬇ 16:9 MP4 · 1920×1080
        </a>
        <a className="btn" href={render.job.outputs.verticalUrl}>
          ⬇ 9:16 MP4 · 1080×1920
        </a>
        <Link className="btn ghost" href="/library">
          Open library
        </Link>
        {render.job.notes.map((n) => (
          <span key={n} className="note">
            ⚠ {n}
          </span>
        ))}
      </div>
    ) : null;

  const quotaNote = user
    ? `${user.quota.remaining} of ${user.quota.limit} videos left this month · 9:16 + 16:9`
    : "Free account: 3 videos a month · no card needed";

  return (
    <div className="wrap">
      {/* HERO */}
      <header className="hero">
        <SiteHeader me={me} />
        <div className="hero-top">
          <h1>
            Your thoughts.
            <br />
            <span className="hl-green">On screen.</span>
            <br />
            <span className="hl-orange">No camera.</span>
          </h1>
          <p className="hero-sub">
            <strong>Presence</strong> is Wellnox Studio&apos;s cloud studio for executives and experts who have plenty to say — but no
            interest in performing for a lens. <strong>Type the idea, pick your colours, hit generate.</strong> Out comes a sharp,
            animated motion-graphics video with your thinking as the star. Below is the interactive studio and its launch film.
          </p>
        </div>
        <p className="tagline">
          Be <mark className="tg-green">Presence</mark>. Be <mark className="tg-orange">Present</mark>. Be <mark className="tg-green">There</mark>.
        </p>
        <div className="hero-meta">
          <span className="chip"><span className="dot" /> Faceless motion graphics</span>
          <span className="chip orange"><span className="dot" /> One video at a time</span>
          <span className="chip"><span className="dot" /> Cloud-based studio</span>
          <span className="chip orange"><span className="dot" /> Built for LinkedIn &amp; Shorts</span>
        </div>
      </header>

      {/* PLAYER */}
      <section className="player-section" id="playerSection" ref={playerSection}>
        <Player
          ref={player}
          scenes={scenes}
          palette={PALETTES[palette]}
          template={template}
          format={format}
          onFormatChange={setFormat}
          fileName={fileName}
          overlay={overlay}
          footer={footer}
          extras={{
            photos: photos.filter((m) => !m.error).map((m) => m.previewUrl),
            clipUrl: clip && !clip.error ? clip.previewUrl : null,
            lowerThird: { name: answers.name, role: answers.role },
            logoUrl: limits.uploads.logo ? brandAssets.logoUrl : null,
            headlineFont,
            watermark: limits.watermark,
          }}
        />
        <p className="player-note">
          <strong>This is the product launch video concept:</strong> “10 reasons executives can build a personal brand — without ever
          talking to a camera.” Every scene is pure motion graphics: kinetic type, highlighter colour, zero footage of a person. Change
          the palette or template in the studio below and the film restyles itself live. Switch to 9:16 to preview the vertical cut.
        </p>
      </section>

      {/* STUDIO */}
      <section className="block" id="studio">
        <div className="sec-head">
          <span className="no green">Studio</span>
          <h2>Make it yours in four moves</h2>
        </div>
        <p className="sec-sub">This is the portal a customer sees after logging in. Everything here is wired to the film above — try it.</p>
        <StudioForm
          palette={palette}
          onPalette={setPalette}
          template={template}
          onTemplate={setTemplate}
          answers={answers}
          onAnswers={setAnswers}
          onGenerate={generate}
          generating={render.phase === "running"}
          quotaNote={quotaNote}
          media={
            <MediaTiles
              loggedIn={Boolean(user)}
              allowed={{ photo: limits.uploads.photo, clip: limits.uploads.clip, logo: limits.uploads.logo }}
              photos={photos}
              clip={clip}
              hasBrandAssets={Boolean(brandAssets.logoUrl || brandAssets.fontUrl)}
              onPhotos={addPhotos}
              onClip={setClipFile}
              onRemove={removeMedia}
              onSkip={() => {
                setPhotos([]);
                setClip(null);
              }}
            />
          }
        />
      </section>

      {/* MODES */}
      <section className="block">
        <div className="sec-head">
          <span className="no">Modes</span>
          <h2>Two ways to show up</h2>
        </div>
        <p className="sec-sub">Not everyone wants the same distance from the camera. The platform covers both — same engine, same polish.</p>
        <div className="modes">
          <div className="mode">
            <div className="vis vis-faceless">
              <span className="tag">Mode A · Faceless</span>
              <div className="words">
                Your ideas,
                <br />
                <em>centre stage</em>
              </div>
            </div>
            <div className="body">
              <h3>Never appear on camera</h3>
              <p>
                Your words become the performance: kinetic type, animated diagrams, highlighted pull-quotes and a clean voiceover track.
                Ideal for executives, consultants and anyone whose diary — or temperament — says no to filming.
              </p>
            </div>
          </div>
          <div className="mode">
            <div className="vis vis-camera">
              <span className="tag">Mode B · You, enhanced</span>
              <div className="person" />
              <span className="float f1">KEY POINT →</span>
              <span className="float f2">YOUR BRAND COLOURS</span>
              <span className="float f3">YOUR WORDS, ANIMATED</span>
            </div>
            <div className="body">
              <h3>Record simply — we dress it up</h3>
              <p>
                Film on your phone with zero editing skill. The platform wraps you in animated backgrounds, moving captions, side graphics
                and branded lower-thirds, so a plain recording looks like a produced show.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* REASONS */}
      <section className="block" id="reasons">
        <div className="sec-head">
          <span className="no green">The film</span>
          <h2>10 reasons — no camera required</h2>
        </div>
        <p className="sec-sub">The full script of the launch video. Tap any reason to jump the player straight to that scene.</p>
        <div className="reasons">
          {REASONS.map((r, i) => (
            <button key={r.t} className="reason" onClick={() => watchFilm(i + 1)}>
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              <span>
                <b>{r.t}</b>
                <span>{r.d}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* PROCESS */}
      <section className="block">
        <div className="sec-head">
          <span className="no">Process</span>
          <h2>From brain dump to broadcast</h2>
        </div>
        <div className="steps">
          <div className="step">
            <span className="s-no">STEP 01</span>
            <h3>Dump the thought</h3>
            <p>Answer five short questions or drop in rough notes. The questionnaire shapes them into a tight, scene-by-scene script — no writing skill needed.</p>
          </div>
          <div className="step">
            <span className="s-no">STEP 02</span>
            <h3>Pick your look</h3>
            <p>Choose a colour palette and one of the templates. Your brand is saved, so every future video comes out consistent without you thinking about design.</p>
          </div>
          <div className="step">
            <span className="s-no">STEP 03</span>
            <h3>Hit generate</h3>
            <p>One click sends it to the cloud renderer: scenes built in code, exported as ready-to-post MP4s — vertical for Shorts and Reels, wide for LinkedIn and YouTube.</p>
          </div>
        </div>
      </section>

      {/* PRICING */}
      <Pricing me={me} />

      {/* CTA */}
      <div className="cta">
        <div>
          <h2>
            Your expertise is the content.
            <br />
            We handle the camera-shy part.
          </h2>
          <p>
            <strong>Presence by Wellnox Studio</strong> — Be Presence. Be Present. Be There. Pick your colours, answer five questions, hit
            generate, and download your film in 9:16 and 16:9.
          </p>
        </div>
        <button className="btn accent" onClick={() => watchFilm(0)} style={{ fontSize: "1rem", padding: "14px 24px" }}>
          ▶ Watch the launch film
        </button>
      </div>

      <footer>
        Presence by Wellnox Studio — a Wellnox Co studio · Launch topic: executive personal branding without a camera · Palette: white
        stage, signal green &amp; hot orange highlighters.
      </footer>
    </div>
  );
}

function RenderOverlay({
  state,
  onRetry,
  onClose,
  preview,
}: {
  state: Extract<RenderState, { phase: "running" } | { phase: "error" }>;
  onRetry: () => void;
  onClose: () => void;
  preview?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (state.phase === "error") {
    return (
      <div className="render-overlay on" role="alert">
        <div className="r-title">Render failed</div>
        <p className="render-error">{state.message}</p>
        <div style={{ display: "flex", gap: 10 }}>
          {state.action ? (
            <a className="btn accent" href={state.action.href} onClick={onClose}>
              {state.action.label}
            </a>
          ) : (
            <button className="btn accent" onClick={onRetry}>
              Retry
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    );
  }

  const job = state.job;
  const progress = job?.progress ?? 0;
  const current = job ? RENDER_STEPS.indexOf(job.progressStep as (typeof RENDER_STEPS)[number]) : -1;
  const queuedLong = (!job || job.status === "queued") && now - state.waitingSince > 4000;

  return (
    <div className="render-overlay on" aria-live="polite">
      <div className="r-title">Rendering your video</div>
      <div className="render-bar">
        <i style={{ width: `${Math.max(2, progress)}%` }} />
      </div>
      <p style={{ margin: 0, fontSize: ".82rem", color: "var(--muted)" }}>
        {preview
          ? "Preview render — in the Presence studio this exports your film as two MP4s, 16:9 and 9:16."
          : queuedLong
          ? "Queued — waiting for a render worker to pick up the job."
          : `${progress}% · 48 seconds of film, rendered at 30fps in 16:9 and 9:16.`}
      </p>
      <div className="render-steps">
        {RENDER_STEPS.map((s, i) => {
          const done = job?.status === "rendering" && i < current;
          const active = i === current;
          return (
            <div key={s} className={done || active ? "ok" : ""}>
              {done ? "✓" : active ? "●" : "→"} {s}
            </div>
          );
        })}
      </div>
    </div>
  );
}
