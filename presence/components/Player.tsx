"use client";

// 12-scene film player: play/pause, prev/next, scene dots, segment bars,
// scene counter, timecode. Renders the shared <Stage> (same code as the MP4).
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { Stage, STAGE_SIZE, type StageMedia } from "./Stage";
import type { Scene } from "@/lib/script";
import type { Palette } from "@/lib/palettes";
import type { Format, TemplateId } from "@/lib/templates";
import { SCENE_MS } from "@/lib/tokens";

export type PlayerHandle = {
  goTo: (i: number) => void;
  play: () => void;
  pause: () => void;
};

type Props = {
  ref?: Ref<PlayerHandle>;
  scenes: Scene[];
  palette: Palette;
  template: TemplateId;
  format: Format;
  onFormatChange: (f: Format) => void;
  fileName: string;
  overlay?: ReactNode;
  footer?: ReactNode;
  /** What the video will contain — previewed through the same <Stage>. */
  extras?: {
    photos?: string[]; // photo i on reason scene i+1
    clipUrl?: string | null; // Mode B
    lowerThird?: { name: string; role: string } | null;
    logoUrl?: string | null;
    headlineFont?: string | null;
    watermark?: boolean;
  };
};

/** Mode B preview: keeps the clip roughly in sync with the film clock. */
function ClipPreview({ src, playing, timeMs }: { src: string; playing: boolean; timeMs: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const want = (timeMs / 1000) % v.duration;
    if (Math.abs(v.currentTime - want) > 0.4) v.currentTime = want;
    if (playing && v.paused) v.play().catch(() => {});
    if (!playing && !v.paused) v.pause();
  }, [playing, timeMs]);
  return <video ref={ref} src={src} muted playsInline preload="auto" style={{ width: "100%", height: "100%", objectFit: "cover" }} />;
}

const ENTRANCE_DONE_MS = 1000;

function fmt(ms: number) {
  const s = Math.floor(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

const RM_QUERY = "(prefers-reduced-motion: reduce)";
function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(RM_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(RM_QUERY).matches,
    () => false,
  );
}

export function Player({ ref, scenes, palette, template, format, onFormatChange, fileName, overlay, footer, extras }: Props) {
  const total = scenes.length;
  const reduced = useReducedMotion();
  // Snapshot of the playback refs, taken each animation frame — render reads only this.
  const [view, setView] = useState({ i: 0, progress: 0, playing: false, entrance: 0 });

  // Playback state lives in refs so the rAF loop always sees the latest values.
  const idx = useRef(0);
  const playing = useRef(false);
  const progress = useRef(0); // ms into the current scene
  const lastTick = useRef(0);
  const shownAt = useRef(0); // wall-clock time the current scene appeared (entrance anim)

  const sync = useCallback(() => {
    setView({
      i: idx.current,
      progress: progress.current,
      playing: playing.current,
      entrance: performance.now() - shownAt.current,
    });
  }, []);

  // The rAF loop is owned by one effect; `wake` (re)starts it from event handlers.
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    let raf: number | null = null;
    const loop = () => {
      const now = performance.now();
      if (playing.current) {
        progress.current += now - lastTick.current;
        if (progress.current >= SCENE_MS) {
          if (idx.current >= total - 1) {
            progress.current = SCENE_MS;
            playing.current = false;
          } else {
            idx.current += 1;
            progress.current -= SCENE_MS;
            shownAt.current = now;
          }
        }
      }
      lastTick.current = now;
      sync();
      raf = playing.current || now - shownAt.current < ENTRANCE_DONE_MS ? requestAnimationFrame(loop) : null;
    };
    wake.current = () => {
      lastTick.current = performance.now();
      if (raf == null) raf = requestAnimationFrame(loop);
    };
    if (!shownAt.current) shownAt.current = performance.now(); // intro pops in on load
    wake.current();
    return () => {
      if (raf != null) cancelAnimationFrame(raf);
      raf = null;
    };
  }, [total, sync]);
  const kick = useCallback(() => wake.current(), []);

  const goTo = useCallback(
    (i: number) => {
      idx.current = Math.max(0, Math.min(total - 1, i));
      progress.current = 0;
      shownAt.current = performance.now();
      kick();
    },
    [total, kick],
  );
  const play = useCallback(() => {
    if (idx.current >= total - 1 && progress.current >= SCENE_MS) goTo(0);
    playing.current = true;
    kick();
  }, [total, goTo, kick]);
  const pause = useCallback(() => {
    playing.current = false;
    sync();
  }, [sync]);

  useImperativeHandle(ref, () => ({ goTo, play, pause }), [goTo, play, pause]);


  // Keep idx in range if the scene list changes.
  useEffect(() => {
    if (idx.current > total - 1) {
      idx.current = total - 1;
      sync();
    }
  }, [total, sync]);

  // Scale the fixed-size stage to the frame width.
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(0);
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFrameW(el.clientWidth));
    ro.observe(el);
    setFrameW(el.clientWidth);
    return () => ro.disconnect();
  }, [format]);

  const size = STAGE_SIZE[format];
  const scale = frameW ? frameW / size.w : 0;
  const i = Math.min(view.i, total - 1);
  const entranceMs = reduced ? Number.POSITIVE_INFINITY : view.entrance;
  const elapsed = i * SCENE_MS + view.progress;
  const scene = scenes[i];
  let media: StageMedia | null = null;
  if (extras?.clipUrl) {
    media = { kind: "clip", node: <ClipPreview src={extras.clipUrl} playing={view.playing} timeMs={elapsed} /> };
  } else if (scene.kind === "reason" && extras?.photos?.[scene.index - 1]) {
    // eslint-disable-next-line @next/next/no-img-element -- local object URL
    media = { kind: "photo", node: <img src={extras.photos[scene.index - 1]} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> };
  }

  return (
    <div className="player-shell">
      <div className="player-bar">
        <span className="live">
          <i /> Presence — launch film, draft 01
        </span>
        <span className="fmt-toggle" role="group" aria-label="Preview format">
          <button className={format === "wide" ? "on" : ""} onClick={() => onFormatChange("wide")} aria-pressed={format === "wide"}>
            16:9
          </button>
          <button className={format === "vertical" ? "on" : ""} onClick={() => onFormatChange("vertical")} aria-pressed={format === "vertical"}>
            9:16
          </button>
        </span>
        <span className="spacer" />
        <span className="file">{fileName}</span>
      </div>
      <div className="seg-track" aria-hidden="true">
        {scenes.map((s, j) => (
          <div key={s.index} className={"seg" + (j < i ? " done" : "")}>
            <i style={{ width: j === i ? `${(Math.min(view.progress, SCENE_MS) / SCENE_MS) * 100}%` : undefined }} />
          </div>
        ))}
      </div>
      <div style={{ position: "relative", marginTop: 12 }}>
        <div
          ref={frameRef}
          className={"stage-frame" + (format === "vertical" ? " vertical" : "")}
          style={{ aspectRatio: `${size.w} / ${size.h}` }}
        >
          {scale > 0 && (
            <div className="stage-scaler" style={{ transform: `scale(${scale})` }}>
              <Stage
                scene={scenes[i]}
                entranceMs={entranceMs}
                palette={palette}
                template={template}
                format={format}
                media={media}
                lowerThird={extras?.clipUrl ? extras.lowerThird : null}
                // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
                logo={extras?.logoUrl ? <img src={extras.logoUrl} alt="" style={{ maxHeight: 40, maxWidth: 200, objectFit: "contain" }} /> : null}
                headlineFont={extras?.headlineFont}
                watermark={extras?.watermark}
              />
            </div>
          )}
          <div className="scene-count mono">
            {String(i + 1).padStart(2, "0")} / {total}
          </div>
        </div>
        {overlay}
      </div>
      <div className="player-controls">
        <button className="btn primary" onClick={() => (view.playing ? pause() : play())} aria-label="Play or pause the launch film">
          {view.playing ? (
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
          )}
          <span>{view.playing ? "Pause" : "Play film"}</span>
        </button>
        <button className="btn ghost" onClick={() => goTo(i - 1)} aria-label="Previous scene">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" /></svg> Prev
        </button>
        <button className="btn ghost" onClick={() => goTo(i + 1)} aria-label="Next scene">
          Next <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" /></svg>
        </button>
        <span className="time-label">
          {fmt(Math.min(elapsed, total * SCENE_MS))} / {fmt(total * SCENE_MS)}
        </span>
        <span className="spacer" style={{ flex: 1 }} />
        <div className="scene-dots" aria-label="Jump to a scene">
          {scenes.map((s, j) => (
            <button
              key={s.index}
              className={j === i ? "on" : ""}
              aria-label={`Scene ${j + 1}`}
              onClick={() => {
                goTo(j);
                pause();
              }}
            >
              {j === 0 ? "▶" : j === total - 1 ? "★" : String(j)}
            </button>
          ))}
        </div>
      </div>
      {footer}
    </div>
  );
}
