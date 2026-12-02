// The motion-graphics stage + scene. SHARED by the web player (components/Player.tsx)
// and the Remotion composition (remotion/PresenceComposition.tsx). Do not fork it —
// if the two drift, the preview lies about the final video.
//
// It is a pure function of its props: which scene, and how many ms since that scene
// started (`entranceMs`). Inline styles only, so it renders identically in Next.js
// and in Remotion's headless browser. Laid out at a fixed logical size and scaled
// to fit by the caller. Each style's look lives in ./stage-looks.tsx.
import type { CSSProperties, ReactNode } from "react";
import type { Scene, TitlePart } from "../lib/script";
import type { Palette } from "../lib/palettes";
import { paletteVars } from "../lib/palettes";
import type { Format, TemplateId } from "../lib/templates";
import { fonts, SCENE_COUNT, SCENE_MS, tokens } from "../lib/tokens";
import { Decor, decorRightPad, highlightStyle, LOOKS, textMotion, type Delay, type Highlight } from "./stage-looks";

/** Logical stage size. Wide renders at ×2 → 1920×1080, vertical ×2 → 1080×1920. */
export const STAGE_SIZE: Record<Format, { w: number; h: number }> = {
  wide: { w: 960, h: 540 },
  vertical: { w: 540, h: 960 },
};

// ---- Motion: pop 0.55s cubic-bezier(.2,1.4,.3,1), stagger .05 / .16 / .28s ----
const POP_MS = 550;
const DELAYS = { d1: 50, d2: 160, d3: 280 } as const;

function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dsx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sx(t) - x;
      const d = dsx(t);
      if (Math.abs(err) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    return sy(t);
  };
}
const popEase = cubicBezier(0.2, 1.4, 0.3, 1);

function pop(entranceMs: number, delay: Delay): CSSProperties {
  const p = Math.min(1, Math.max(0, (entranceMs - DELAYS[delay]) / POP_MS));
  if (p >= 1) return {};
  const e = popEase(p);
  return {
    opacity: Math.min(1, Math.max(0, e)),
    transform: `translateY(${26 * (1 - e)}px) scale(${0.97 + 0.03 * e})`,
  };
}

// ---- Type scale + launch decor geometry, per format × base layout ----
type Base = "kinetic" | "editorial";
type Metrics = {
  pad: string;
  padEditorialLeft: number;
  kicker: number;
  bigNum: number;
  h2: number;
  p: number;
  circle: { size: number; right: number; top: number };
  ring: { size: number; border: number; left: number; bottom: number };
  bar: { w: number; h: number; left: number; top: number };
};

const METRICS: Record<Format, Record<Base, Metrics>> = {
  wide: {
    kinetic: {
      pad: "36px 77px", padEditorialLeft: 86, kicker: 12, bigNum: 99, h2: 46, p: 18,
      circle: { size: 340, right: -110, top: -120 },
      ring: { size: 190, border: 26, left: -70, bottom: -80 },
      bar: { w: 180, h: 16, left: 36, top: 34 },
    },
    editorial: {
      pad: "36px 77px", padEditorialLeft: 86, kicker: 12, bigNum: 58, h2: 40, p: 18,
      circle: { size: 340, right: -110, top: -120 },
      ring: { size: 190, border: 26, left: -70, bottom: -80 },
      bar: { w: 180, h: 16, left: 36, top: 34 },
    },
  },
  vertical: {
    kinetic: {
      pad: "96px 48px", padEditorialLeft: 48, kicker: 13, bigNum: 124, h2: 44, p: 20,
      circle: { size: 340, right: -130, top: -110 },
      ring: { size: 190, border: 26, left: -70, bottom: -60 },
      bar: { w: 140, h: 14, left: 32, top: 44 },
    },
    editorial: {
      pad: "96px 48px", padEditorialLeft: 48, kicker: 13, bigNum: 80, h2: 38, p: 20,
      circle: { size: 340, right: -130, top: -110 },
      ring: { size: 190, border: 26, left: -70, bottom: -60 },
      bar: { w: 140, h: 14, left: 32, top: 44 },
    },
  },
};

function Title({ parts, highlight, entranceMs }: { parts: TitlePart[]; highlight: Highlight; entranceMs: number }) {
  return (
    <>
      {parts.map((part, i) =>
        part.hl ? (
          <span key={i} style={highlightStyle(highlight, part.hl, entranceMs)}>
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

export type StageMedia = {
  kind: "photo" | "clip";
  /** The <img> / <video> element. Injected by the caller, because the web player and
   *  Remotion need different elements (<video> vs <OffthreadVideo>). Layout is shared. */
  node: ReactNode;
};

export type StageProps = {
  scene: Scene;
  /** ms since this scene became visible; drives the entrance animation. */
  entranceMs: number;
  palette: Palette;
  template: TemplateId;
  format: Format;
  /** Photo for this scene, or the Mode B clip (persists across scenes). */
  media?: StageMedia | null;
  /** Mode B lower-third. */
  lowerThird?: { name: string; role: string } | null;
  /** Brand logo element; replaces the decorative bar top-left. */
  logo?: ReactNode;
  /** CSS font-family of a loaded brand font, used for headlines. */
  headlineFont?: string | null;
  /** Free plan: "Made with Presence" on the end card. */
  watermark?: boolean;
};

// Media frame geometry (logical px), per format and media kind.
const FRAME: Record<Format, Record<StageMedia["kind"], { w: number; h: number }>> = {
  wide: { clip: { w: 252, h: 448 }, photo: { w: 330, h: 392 } },
  vertical: { clip: { w: 330, h: 520 }, photo: { w: 420, h: 380 } },
};
// Smaller type when the text shares the stage with media.
const WITH_MEDIA: Record<Format, Record<Base, { bigNum: number; h2: number; p: number }>> = {
  wide: { kinetic: { bigNum: 66, h2: 34, p: 16 }, editorial: { bigNum: 46, h2: 31, p: 16 } },
  vertical: { kinetic: { bigNum: 72, h2: 33, p: 18 }, editorial: { bigNum: 56, h2: 30, p: 18 } },
};

export function Stage({ scene, entranceMs, palette, template, format, media, lowerThird, logo, headlineFont, watermark }: StageProps) {
  const { w, h } = STAGE_SIZE[format];
  const look = LOOKS[template] ?? LOOKS.kinetic;
  const left = look.align === "left";
  const fill = scene.kind === "reason" && (scene.reasonNumber ?? 0) % 2 === 1;
  const base = METRICS[format][look.base];
  const sized = media ? { ...base, ...WITH_MEDIA[format][look.base] } : base;
  const m = { ...sized, h2: Math.round(sized.h2 * look.scale.h2), bigNum: Math.round(sized.bigNum * look.scale.bigNum) };
  const headline = headlineFont ? `"${headlineFont}", ${look.headlineFont}` : look.headlineFont;
  const motion = (d: Delay) => textMotion(look.motion, entranceMs, d, pop);
  // Decor animates on a finite clock (reduced motion → a still frame).
  const decorMs = Number.isFinite(entranceMs) ? Math.max(0, entranceMs) : 2000;
  const filmMs = scene.index * SCENE_MS + Math.min(decorMs, SCENE_MS);

  // Where the text goes, leaving room for the media frame and the decor.
  const frame = media ? FRAME[format][media.kind] : null;
  const wide = format === "wide";
  const rightPad = decorRightPad({ template, format, hasMedia: Boolean(media) });
  const frameBox: CSSProperties | null = frame
    ? wide
      ? { right: 64, top: (h - frame.h) / 2 }
      : { left: (w - frame.w) / 2, top: 92 }
    : null;
  const textPad: CSSProperties = frame
    ? wide
      ? { padding: "36px 0 36px 70px", paddingRight: frame.w + 64 + 44 }
      : { padding: `${92 + frame.h + 34}px 44px 40px`, justifyContent: "flex-start" }
    : {
        // Only set the sides that change: React turns `paddingLeft: undefined` into
        // "padding-left: 0", which used to knock the Kinetic layout off centre.
        padding: m.pad,
        ...(left ? { paddingLeft: m.padEditorialLeft } : {}),
        ...(rightPad ? { paddingRight: rightPad } : {}),
      };
  const align = (frame && wide) || left ? "flex-start" : "center";
  const textAlign = (frame && wide) || left ? "left" : "center";

  // On a dark stage, a black "second" colour (single-accent palettes) can't be seen: use near-white.
  const vars = paletteVars(palette);
  if (look.dark && palette.secondBright === "#0a0a0a") vars["--second-bright"] = "#e8ebf0";

  const frameEl = frame && media && (
    <div
      key={media.kind === "clip" ? "clip" : `photo-${scene.index}`}
      style={{
        ...(media.kind === "photo" ? pop(entranceMs, "d1") : {}),
        position: "absolute", ...frameBox, width: frame.w, height: frame.h,
        border: `4px solid ${look.dark ? "#f5f7fa" : tokens.ink}`, borderRadius: 18, overflow: "hidden", background: "#111",
        boxShadow: `10px 10px 0 var(--accent-bright)`, boxSizing: "border-box", zIndex: 1,
      }}
    >
      {media.node}
    </div>
  );

  return (
    <div
      style={{
        ...(vars as CSSProperties),
        position: "relative",
        width: w,
        height: h,
        overflow: "hidden",
        background: look.background,
        fontFamily: fonts.body,
        color: look.ink,
        WebkitFontSmoothing: "antialiased",
      }}
    >
      <Decor
        template={template}
        format={format}
        w={w}
        h={h}
        sceneIndex={scene.index}
        sceneCount={SCENE_COUNT}
        sceneKind={scene.kind}
        reasonNumber={scene.reasonNumber}
        entranceMs={decorMs}
        filmMs={filmMs}
        palette={palette}
        hasMedia={Boolean(media)}
        hasLogo={Boolean(logo)}
        m={m}
      />
      {logo && (
        <div
          style={{
            position: "absolute", left: m.bar.left, top: m.bar.top - 10, height: 40, maxWidth: 200, display: "flex", alignItems: "center", zIndex: 2,
            ...(look.dark ? { background: "#fff", borderRadius: 10, padding: "4px 10px" } : {}),
          }}
        >
          {logo}
        </div>
      )}

      {/* The Mode B clip persists across scenes, so it lives outside the keyed scene. */}
      {media?.kind === "clip" && frameEl}

      {/* Scene */}
      <div
        key={scene.index}
        style={{
          position: "absolute", inset: 0, display: "flex", flexDirection: "column",
          alignItems: align,
          justifyContent: "center",
          textAlign,
          boxSizing: "border-box",
          overflow: "hidden",
          ...textPad,
        }}
      >
        {media?.kind === "photo" && frameEl}
        {scene.kicker && (
          <span
            style={{
              ...motion("d1"),
              fontFamily: fonts.mono, fontSize: m.kicker, fontWeight: 700, letterSpacing: "0.14em",
              textTransform: "uppercase", padding: "6px 12px", borderRadius: 6, marginBottom: 18, maxWidth: "100%",
              ...look.kicker,
            }}
          >
            {scene.kicker}
          </span>
        )}
        {scene.kind === "reason" && (
          <div
            style={{
              ...motion("d1"),
              fontFamily: headline, fontWeight: 900, fontSize: m.bigNum, lineHeight: 0.9,
              marginBottom: 6,
              ...look.bigNum(fill),
            }}
          >
            {String(scene.reasonNumber).padStart(2, "0")}
            {template === "datastory" && <span style={{ fontSize: "0.34em", color: "#71717a", marginLeft: 6 }}>/10</span>}
          </div>
        )}
        <h2
          style={{
            ...motion("d2"),
            fontFamily: headline, fontWeight: look.headlineWeight, textTransform: look.uppercase ? "uppercase" : "none",
            fontSize: m.h2, lineHeight: look.uppercase ? 1.02 : 1.12, letterSpacing: look.uppercase ? "-0.015em" : "0",
            margin: "0 0 14px", maxWidth: Math.min(820, w - 80), overflowWrap: "break-word",
          }}
        >
          <Title parts={scene.title} highlight={look.highlight} entranceMs={decorMs} />
        </h2>
        <p
          style={{
            ...motion("d3"),
            margin: 0, color: look.ink2, fontSize: m.p, lineHeight: 1.5,
            maxWidth: Math.min(600, w - 80), fontWeight: 500, overflowWrap: "break-word",
          }}
        >
          {scene.body}
        </p>
      </div>

      {/* Mode B lower-third: name + role */}
      {lowerThird && (lowerThird.name || lowerThird.role) && (
        <div
          style={{
            ...(scene.index === 0 ? pop(entranceMs, "d3") : {}),
            position: "absolute", zIndex: 3,
            ...(wide ? { left: 70, bottom: 34 } : { left: (w - FRAME.vertical.clip.w) / 2 + 16, top: 92 + FRAME.vertical.clip.h - 84 }),
            display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4,
          }}
        >
          {lowerThird.name && (
            <span style={{ background: tokens.ink, color: "#fff", fontFamily: headline, fontWeight: 900, textTransform: "uppercase", fontSize: 18, padding: "6px 12px", borderRadius: 6 }}>
              {lowerThird.name}
            </span>
          )}
          {lowerThird.role && (
            <span style={{ background: "var(--accent-bright)", color: "var(--accent-ink)", fontFamily: fonts.mono, fontWeight: 700, fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase", padding: "5px 10px", borderRadius: 6, border: `2px solid ${tokens.ink}` }}>
              {lowerThird.role}
            </span>
          )}
        </div>
      )}

      {/* Free plan: watermark on the end card */}
      {watermark && scene.kind === "outro" && (
        <div
          style={{
            position: "absolute", left: "50%", bottom: wide ? 22 : 40, transform: "translateX(-50%)", zIndex: 3,
            fontFamily: fonts.mono, fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase",
            background: "#fff", color: tokens.ink, border: `2px solid ${tokens.ink}`, borderRadius: 999, padding: "6px 14px", whiteSpace: "nowrap",
          }}
        >
          Made with Presence · by Wellnox Studio
        </div>
      )}
    </div>
  );
}
