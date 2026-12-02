// The motion-graphics stage + scene. SHARED by the web player (components/Player.tsx)
// and the Remotion composition (remotion/PresenceComposition.tsx). Do not fork it —
// if the two drift, the preview lies about the final video.
//
// It is a pure function of its props: which scene, and how many ms since that scene
// started (`entranceMs`). Inline styles only, so it renders identically in Next.js
// and in Remotion's headless browser. Laid out at a fixed logical size and scaled
// to fit by the caller.
import type { CSSProperties } from "react";
import type { Scene, TitlePart } from "../lib/script";
import type { Palette } from "../lib/palettes";
import { paletteVars } from "../lib/palettes";
import type { Format, TemplateId } from "../lib/templates";
import { fonts, tokens } from "../lib/tokens";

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

function pop(entranceMs: number, delay: keyof typeof DELAYS): CSSProperties {
  const p = Math.min(1, Math.max(0, (entranceMs - DELAYS[delay]) / POP_MS));
  if (p >= 1) return {};
  const e = popEase(p);
  return {
    opacity: Math.min(1, Math.max(0, e)),
    transform: `translateY(${26 * (1 - e)}px) scale(${0.97 + 0.03 * e})`,
  };
}

// ---- Layout per format × template ----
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

const METRICS: Record<Format, Record<TemplateId, Metrics>> = {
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

function Title({ parts }: { parts: TitlePart[] }) {
  return (
    <>
      {parts.map((part, i) =>
        part.hl ? (
          <span
            key={i}
            style={{
              boxShadow: `inset 0 -0.42em 0 ${part.hl === "green" ? "var(--accent-bright)" : "var(--second-bright)"}`,
            }}
          >
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

export type StageProps = {
  scene: Scene;
  /** ms since this scene became visible; drives the entrance animation. */
  entranceMs: number;
  palette: Palette;
  template: TemplateId;
  format: Format;
};

export function Stage({ scene, entranceMs, palette, template, format }: StageProps) {
  const { w, h } = STAGE_SIZE[format];
  const m = METRICS[format][template];
  const editorial = template === "editorial";
  const fill = scene.kind === "reason" && (scene.reasonNumber ?? 0) % 2 === 1;

  return (
    <div
      style={{
        ...(paletteVars(palette) as CSSProperties),
        position: "relative",
        width: w,
        height: h,
        overflow: "hidden",
        background: `radial-gradient(circle at 1px 1px, #e3e3de 1px, transparent 0) 0 0/26px 26px, ${tokens.bg}`,
        fontFamily: fonts.body,
        color: tokens.ink,
        WebkitFontSmoothing: "antialiased",
      }}
    >
      {/* Decorative shapes */}
      <div
        style={{
          position: "absolute", width: m.circle.size, height: m.circle.size, borderRadius: "50%",
          background: "var(--accent-bright)", opacity: editorial ? 0.28 : 0.5,
          right: m.circle.right, top: m.circle.top,
        }}
      />
      <div
        style={{
          position: "absolute", width: m.ring.size, height: m.ring.size, borderRadius: "50%",
          border: `${m.ring.border}px solid var(--second-bright)`, opacity: 0.55,
          left: m.ring.left, bottom: m.ring.bottom, boxSizing: "border-box",
        }}
      />
      <div
        style={{
          position: "absolute", height: m.bar.h, width: m.bar.w, background: tokens.ink,
          left: m.bar.left, top: m.bar.top, borderRadius: 99,
        }}
      />

      {/* Scene */}
      <div
        key={scene.index}
        style={{
          position: "absolute", inset: 0, display: "flex", flexDirection: "column",
          alignItems: editorial ? "flex-start" : "center",
          justifyContent: "center",
          textAlign: editorial ? "left" : "center",
          padding: m.pad,
          paddingLeft: editorial ? m.padEditorialLeft : undefined,
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        {scene.kicker && (
          <span
            style={{
              ...pop(entranceMs, "d1"),
              fontFamily: fonts.mono, fontSize: m.kicker, fontWeight: 700, letterSpacing: "0.14em",
              textTransform: "uppercase", background: tokens.ink, color: "#fff",
              padding: "6px 12px", borderRadius: 6, marginBottom: 18, maxWidth: "100%",
            }}
          >
            {scene.kicker}
          </span>
        )}
        {scene.kind === "reason" && (
          <div
            style={{
              ...pop(entranceMs, "d1"),
              fontFamily: fonts.headline, fontWeight: 900, fontSize: m.bigNum, lineHeight: 0.9,
              color: fill ? "var(--accent)" : "transparent",
              WebkitTextStroke: `2.5px ${tokens.ink}`,
              marginBottom: 6,
            }}
          >
            {String(scene.reasonNumber).padStart(2, "0")}
          </div>
        )}
        <h2
          style={{
            ...pop(entranceMs, "d2"),
            fontFamily: fonts.headline, fontWeight: 900, textTransform: "uppercase",
            fontSize: m.h2, lineHeight: 1.02, letterSpacing: "-0.015em",
            margin: "0 0 14px", maxWidth: Math.min(820, w - 80), overflowWrap: "break-word",
          }}
        >
          <Title parts={scene.title} />
        </h2>
        <p
          style={{
            ...pop(entranceMs, "d3"),
            margin: 0, color: tokens.ink2, fontSize: m.p, lineHeight: 1.5,
            maxWidth: Math.min(600, w - 80), fontWeight: 500, overflowWrap: "break-word",
          }}
        >
          {scene.body}
        </p>
      </div>
    </div>
  );
}
