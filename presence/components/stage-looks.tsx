// Visual styles ("looks") for the shared <Stage>. Each style sets its own ground, ink,
// lettering, entrance motion, highlight and an animated decor layer. Everything here
// is a pure function of time, so the web preview and the Remotion MP4 stay identical.
// Kinetic Type and Editorial are the launch looks; the other four were added at
// Gayan's request (Dec 2026), inspired by categories of motion work — not copies.
import type { CSSProperties, ReactNode } from "react";
import type { Palette } from "../lib/palettes";
import type { Format, TemplateId } from "../lib/templates";
import { fonts, tokens } from "../lib/tokens";

// ---------------- easing + deterministic randomness ----------------
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function lerpHex(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => [(s >> 16) & 255, (s >> 8) & 255, s & 255];
  const [ar, ag, ab] = ch(pa), [br, bg, bb] = ch(pb);
  const m = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `rgb(${m(ar, br)},${m(ag, bg)},${m(ab, bb)})`;
}

// ---------------- the looks ----------------
export type TextMotion = "pop" | "write" | "rise" | "glow";
export type Highlight = "box" | "marker" | "bar" | "glow";

export type Look = {
  /** Which launch layout's type scale it builds on. */
  base: "kinetic" | "editorial";
  align: "center" | "left";
  background: string;
  ink: string;
  ink2: string;
  headlineFont: string;
  headlineWeight: number;
  uppercase: boolean;
  /** Multiplies headline / big-number sizes of the base scale. */
  scale: { h2: number; bigNum: number };
  motion: TextMotion;
  highlight: Highlight;
  kicker: CSSProperties;
  bigNum: (fill: boolean) => CSSProperties;
  dark: boolean;
};

const DOT_GRID = `radial-gradient(circle at 1px 1px, #e3e3de 1px, transparent 0) 0 0/26px 26px, ${tokens.bg}`;
const brandKicker: CSSProperties = { background: tokens.ink, color: "#fff" };
const brandNum = (fill: boolean): CSSProperties => ({
  color: fill ? "var(--accent)" : "transparent",
  WebkitTextStroke: `2.5px ${tokens.ink}`,
});

export const LOOKS: Record<TemplateId, Look> = {
  kinetic: {
    base: "kinetic", align: "center", background: DOT_GRID, ink: tokens.ink, ink2: tokens.ink2,
    headlineFont: fonts.headline, headlineWeight: 900, uppercase: true, scale: { h2: 1, bigNum: 1 },
    motion: "pop", highlight: "box", kicker: brandKicker, bigNum: brandNum, dark: false,
  },
  editorial: {
    base: "editorial", align: "left", background: DOT_GRID, ink: tokens.ink, ink2: tokens.ink2,
    headlineFont: fonts.headline, headlineWeight: 900, uppercase: true, scale: { h2: 1, bigNum: 1 },
    motion: "pop", highlight: "box", kicker: brandKicker, bigNum: brandNum, dark: false,
  },
  whiteboard: {
    base: "editorial", align: "left",
    background: "radial-gradient(ellipse at 50% 38%, #ffffff 0%, #f6f6f1 70%, #ecece5 100%)",
    ink: "#1d2433", ink2: "#3c4352",
    headlineFont: '"Kalam", "Archivo", cursive', headlineWeight: 700, uppercase: false,
    scale: { h2: 1.18, bigNum: 1.05 }, motion: "write", highlight: "marker",
    kicker: { background: "transparent", color: "#1d2433", border: "2px solid #1d2433", fontFamily: '"Kalam", cursive', letterSpacing: "0.04em", fontSize: "1.15em" },
    bigNum: (fill) => ({ color: fill ? "var(--accent)" : "#1d2433", fontFamily: '"Kalam", cursive', fontWeight: 700 }),
    dark: false,
  },
  datastory: {
    base: "editorial", align: "left",
    background: "linear-gradient(#e7ebf0 1px, transparent 1px) 0 0/24px 24px, linear-gradient(90deg, #e7ebf0 1px, transparent 1px) 0 0/24px 24px, #f8f9fb",
    ink: tokens.ink, ink2: tokens.ink2,
    headlineFont: fonts.headline, headlineWeight: 900, uppercase: true, scale: { h2: 0.92, bigNum: 0.9 },
    motion: "rise", highlight: "bar", kicker: brandKicker,
    bigNum: () => ({ color: tokens.ink, fontFamily: fonts.mono, fontWeight: 700, letterSpacing: "-0.04em" }),
    dark: false,
  },
  shapemorph: {
    base: "kinetic", align: "center", background: "#ffffff", ink: tokens.ink, ink2: tokens.ink2,
    headlineFont: fonts.headline, headlineWeight: 900, uppercase: true, scale: { h2: 1, bigNum: 1 },
    motion: "pop", highlight: "box", kicker: brandKicker, bigNum: brandNum, dark: false,
  },
  particles: {
    base: "kinetic", align: "center",
    background: "radial-gradient(ellipse at 50% 46%, #1b2130 0%, #0c0f15 58%, #06070a 100%)",
    ink: "#f5f7fa", ink2: "#aeb6c4",
    headlineFont: fonts.headline, headlineWeight: 900, uppercase: true, scale: { h2: 1, bigNum: 1 },
    motion: "glow", highlight: "glow",
    kicker: { background: "var(--accent-bright)", color: "var(--accent-ink)" },
    bigNum: (fill) => ({ color: fill ? "var(--accent-bright)" : "transparent", WebkitTextStroke: "2.5px #f5f7fa" }),
    dark: true,
  },
};

// ---------------- text entrance ----------------
export type Delay = "d1" | "d2" | "d3";

export function textMotion(
  motion: TextMotion,
  entranceMs: number,
  delay: Delay,
  pop: (ms: number, d: Delay) => CSSProperties,
): CSSProperties {
  if (motion === "pop") return pop(entranceMs, delay);
  if (motion === "write") {
    // Written on left to right, like a marker: kicker → title → body.
    const start = { d1: 0, d2: 220, d3: 950 }[delay];
    const e = easeOutCubic((entranceMs - start) / (delay === "d2" ? 750 : 600));
    if (e >= 1) return {};
    return { clipPath: `inset(-25% ${(100 - 100 * e).toFixed(2)}% -25% -6%)`, opacity: e > 0 ? 1 : 0 };
  }
  if (motion === "rise") {
    const start = { d1: 60, d2: 180, d3: 320 }[delay];
    const e = easeOutCubic((entranceMs - start) / 450);
    if (e >= 1) return {};
    return { opacity: e, transform: `translateY(${22 * (1 - e)}px)` };
  }
  // glow: out of focus into focus
  const start = { d1: 100, d2: 260, d3: 460 }[delay];
  const e = easeOutCubic((entranceMs - start) / 700);
  if (e >= 1) return {};
  return { opacity: e, filter: `blur(${(8 * (1 - e)).toFixed(2)}px)`, transform: `scale(${1.06 - 0.06 * e})` };
}

// ---------------- highlights ----------------
export function highlightStyle(kind: Highlight, color: "green" | "orange", entranceMs: number): CSSProperties {
  const v = color === "green" ? "var(--accent-bright)" : "var(--second-bright)";
  if (kind === "box") return { boxShadow: `inset 0 -0.42em 0 ${v}` };
  if (kind === "bar") return { boxShadow: `inset 0 -0.2em 0 ${v}` };
  if (kind === "glow") return { color: v, textShadow: `0 0 18px ${v}` };
  // marker: an underline swiped in after the title is written
  const e = easeOutCubic((entranceMs - 780) / 420);
  return {
    backgroundImage: `linear-gradient(${v}, ${v})`,
    backgroundRepeat: "no-repeat",
    backgroundPosition: "0 90%",
    backgroundSize: `${(100 * e).toFixed(1)}% 0.24em`,
  };
}

// ---------------- decor layers ----------------
export type DecorCtx = {
  template: TemplateId;
  format: Format;
  w: number;
  h: number;
  sceneIndex: number;
  sceneCount: number;
  sceneKind: "intro" | "reason" | "outro";
  reasonNumber?: number;
  entranceMs: number; // finite
  filmMs: number;
  palette: Palette;
  hasMedia: boolean;
  hasLogo: boolean;
  m: { circle: { size: number; right: number; top: number }; ring: { size: number; border: number; left: number; bottom: number }; bar: { w: number; h: number; left: number; top: number } };
};

/** Space the decor needs on the right (wide), so text keeps clear of it. */
export function decorRightPad(ctx: Pick<DecorCtx, "template" | "format" | "hasMedia">) {
  return ctx.template === "datastory" && ctx.format === "wide" && !ctx.hasMedia ? 330 : 0;
}

export function Decor(ctx: DecorCtx): ReactNode {
  switch (ctx.template) {
    case "kinetic":
    case "editorial":
      return <LaunchDecor {...ctx} />;
    case "whiteboard":
      return <WhiteboardDecor {...ctx} />;
    case "datastory":
      return <DataDecor {...ctx} />;
    case "shapemorph":
      return <ShapeDecor {...ctx} />;
    case "particles":
      return <ParticleDecor {...ctx} />;
  }
}

function LaunchDecor({ m, template, hasLogo }: DecorCtx) {
  return (
    <>
      <div
        style={{
          position: "absolute", width: m.circle.size, height: m.circle.size, borderRadius: "50%",
          background: "var(--accent-bright)", opacity: template === "editorial" ? 0.28 : 0.5,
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
      {!hasLogo && (
        <div style={{ position: "absolute", height: m.bar.h, width: m.bar.w, background: tokens.ink, left: m.bar.left, top: m.bar.top, borderRadius: 99 }} />
      )}
    </>
  );
}

/** Marker doodles drawn on each scene: an arrow, a scribbled loop, a star. */
function WhiteboardDecor({ w, h, format, entranceMs, hasMedia, sceneIndex }: DecorCtx) {
  const draw = (start: number, dur: number) => 1 - easeOutCubic((entranceMs - start) / dur);
  const wide = format === "wide";
  // A wobbly loop around a point: two slightly different turns.
  const loop = (cx: number, cy: number, rx: number, ry: number) => {
    const rnd = mulberry32(11 + sceneIndex);
    const pts: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2.15 - 0.6;
      const k = 1 + (rnd() - 0.5) * 0.08;
      pts.push(`${(cx + Math.cos(a) * rx * k).toFixed(1)},${(cy + Math.sin(a) * ry * k).toFixed(1)}`);
    }
    return "M" + pts.join(" L");
  };
  const stroke = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const arrow = wide
    ? { body: `M ${w - 230} 64 C ${w - 150} 50, ${w - 110} 96, ${w - 120} 160`, head: `M ${w - 138} 140 L ${w - 120} 162 L ${w - 100} 142` }
    : { body: `M ${w - 170} 60 C ${w - 100} 50, ${w - 70} 90, ${w - 80} 150`, head: `M ${w - 98} 130 L ${w - 80} 152 L ${w - 60} 132` };
  const scribble = wide ? loop(92, h - 78, 52, 34) : loop(90, h - 90, 56, 38);
  const star = wide ? { x: w - 70, y: h - 70 } : { x: w - 70, y: h - 120 };
  const starPath = (() => {
    let d = "";
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
      d += `${i ? " L" : "M"} ${(star.x + Math.cos(a) * 20).toFixed(1)} ${(star.y + Math.sin(a) * 20).toFixed(1)}`;
    }
    return d + " Z";
  })();
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0 }}>
      {!hasMedia && (
        <g stroke="var(--accent)" strokeWidth={5} {...stroke}>
          <path d={arrow.body} pathLength={1} strokeDasharray={1} strokeDashoffset={draw(500, 600)} />
          <path d={arrow.head} pathLength={1} strokeDasharray={1} strokeDashoffset={draw(1050, 250)} />
        </g>
      )}
      <path d={scribble} stroke="var(--second-bright)" strokeWidth={6} opacity={0.85} {...stroke} pathLength={1} strokeDasharray={1} strokeDashoffset={draw(250, 800)} />
      <path d={starPath} stroke="#1d2433" strokeWidth={3} {...stroke} pathLength={1} strokeDasharray={1} strokeDashoffset={draw(1300, 500)} />
    </svg>
  );
}

/** Graph paper, a 10-bar chart that fills reason by reason, and a film timeline. */
function DataDecor({ w, h, format, entranceMs, filmMs, sceneKind, reasonNumber, hasMedia, sceneCount }: DecorCtx) {
  const wide = format === "wide";
  const showChart = !hasMedia;
  const chart = wide ? { x: 640, base: 400, maxH: 250, bw: 20, gap: 8 } : { x: 66, base: 880, maxH: 120, bw: 32, gap: 10 };
  const heights = Array.from({ length: 10 }, (_, i) => 0.28 + 0.07 * i + ((i * 37) % 5) * 0.025);
  const cur = sceneKind === "reason" ? reasonNumber ?? 0 : sceneKind === "outro" ? 11 : 0;
  const total = sceneCount * 4000;
  const progress = clamp01(filmMs / total);
  const tl = wide ? { x0: 40, x1: w - 40, y: h - 24 } : { x0: 48, x1: w - 48, y: h - 36 };
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0 }}>
      {showChart && (
        <g>
          <line x1={chart.x - 8} x2={chart.x + 10 * (chart.bw + chart.gap)} y1={chart.base} y2={chart.base} stroke={tokens.ink} strokeWidth={2} />
          {heights.map((hr, i) => {
            const n = i + 1;
            const state = sceneKind === "intro" ? "ghost" : n < cur ? "past" : n === cur ? "now" : "future";
            const grow =
              state === "now" ? easeOutCubic((entranceMs - 150) / 700) : state === "ghost" ? easeOutCubic((entranceMs - i * 60) / 500) : sceneKind === "outro" ? easeOutCubic((entranceMs - i * 50) / 400) : 1;
            const bh = chart.maxH * hr * grow;
            const x = chart.x + i * (chart.bw + chart.gap);
            const fill = state === "now" || sceneKind === "outro" ? "var(--accent)" : state === "past" ? tokens.ink : "none";
            return (
              <rect
                key={i}
                x={x}
                y={chart.base - bh}
                width={chart.bw}
                height={Math.max(0, bh)}
                rx={3}
                fill={fill}
                stroke={fill === "none" ? "#c3ccd7" : "none"}
                strokeWidth={2}
              />
            );
          })}
          <text x={chart.x - 8} y={chart.base + 22} fontFamily={fonts.mono} fontSize={11} fontWeight={700} fill="#71717a" letterSpacing="0.08em">
            {cur >= 1 && cur <= 10 ? `REASON ${String(cur).padStart(2, "0")} OF 10` : sceneKind === "outro" ? "10 OF 10" : "10 REASONS"}
          </text>
        </g>
      )}
      <line x1={tl.x0} x2={tl.x1} y1={tl.y} y2={tl.y} stroke="#cdd4dd" strokeWidth={3} strokeLinecap="round" />
      <line x1={tl.x0} x2={tl.x0 + (tl.x1 - tl.x0) * progress} y1={tl.y} y2={tl.y} stroke="var(--accent)" strokeWidth={3} strokeLinecap="round" />
      {Array.from({ length: sceneCount + 1 }, (_, i) => (
        <line key={i} x1={tl.x0 + ((tl.x1 - tl.x0) * i) / sceneCount} x2={tl.x0 + ((tl.x1 - tl.x0) * i) / sceneCount} y1={tl.y - 5} y2={tl.y + 5} stroke="#aab4c0" strokeWidth={1.5} />
      ))}
      <circle cx={tl.x0 + (tl.x1 - tl.x0) * progress} cy={tl.y} r={6} fill={tokens.ink} stroke="#fff" strokeWidth={2} />
    </svg>
  );
}

// Shape Morph: one shape per scene, morphing from the previous scene's shape.
const SHAPES: [number, number, number][] = [
  [0, 0, 0], [3, 0.14, 0], [4, 0.11, Math.PI / 4], [5, 0.12, 0], [6, 0.08, 0], [2, 0.2, 0],
  [8, 0.06, 0], [3, 0.2, Math.PI], [4, 0.16, 0], [5, 0.09, Math.PI / 5], [7, 0.1, 0], [0, 0, 0],
];
function shapePath(cx: number, cy: number, R: number, a: [number, number, number], b: [number, number, number], t: number, rot: number) {
  const pts: string[] = [];
  const N = 96;
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    const ra = 1 + a[1] * Math.cos(a[0] * th + a[2]);
    const rb = 1 + b[1] * Math.cos(b[0] * th + b[2]);
    const r = R * (ra + (rb - ra) * t);
    pts.push(`${(cx + Math.cos(th + rot) * r).toFixed(1)},${(cy + Math.sin(th + rot) * r).toFixed(1)}`);
  }
  return "M" + pts.join(" L") + " Z";
}
function ShapeDecor({ w, h, format, sceneIndex, entranceMs, filmMs, palette, hasMedia }: DecorCtx) {
  const wide = format === "wide";
  const t = easeInOutCubic(entranceMs / 900);
  const prev = SHAPES[Math.max(0, sceneIndex - 1) % SHAPES.length];
  const cur = SHAPES[sceneIndex % SHAPES.length];
  const from = sceneIndex === 0 ? cur : prev;
  const c = hasMedia ? (wide ? { x: 300, y: 270, R: 190 } : { x: 270, y: 760, R: 170 }) : wide ? { x: 480, y: 270, R: 225 } : { x: 270, y: 470, R: 225 };
  const rot = (filmMs / 1000) * 0.1;
  // Alternate colours; a black "second" (single-accent palettes) uses the deeper accent instead.
  const second = palette.secondBright === "#0a0a0a" ? palette.accent : palette.secondBright;
  const colors = [palette.accentBright, second];
  const fromCol = colors[Math.max(0, sceneIndex - 1) % 2];
  const toCol = colors[sceneIndex % 2];
  const orbitA = (filmMs / 1000) * 0.9;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0 }}>
      <path d={shapePath(c.x, c.y, c.R, from, cur, t, rot)} fill={lerpHex(fromCol, toCol, t)} opacity={0.5} />
      <path d={shapePath(c.x, c.y, c.R * 1.16, from, cur, t, -rot * 0.7)} fill="none" stroke={tokens.ink} strokeWidth={2} opacity={0.18} />
      <circle cx={c.x + Math.cos(orbitA) * c.R * 1.16} cy={c.y + Math.sin(orbitA) * c.R * 1.16} r={9} fill={tokens.ink} />
    </svg>
  );
}

// Particles: a tilted, slowly turning ring of light around the words, over a starfield.
const RING = (() => {
  const rnd = mulberry32(7);
  return Array.from({ length: 240 }, () => ({ u: rnd() * Math.PI * 2, v: rnd() * Math.PI * 2, s: 0.8 + rnd() * 2.2, c: rnd() }));
})();
const STARS = (() => {
  const rnd = mulberry32(3);
  return Array.from({ length: 70 }, () => ({ x: rnd(), y: rnd(), s: 0.5 + rnd() * 1.1, p: rnd() * Math.PI * 2 }));
})();
function ParticleDecor({ w, h, format, entranceMs, filmMs }: DecorCtx) {
  const wide = format === "wide";
  const cx = w / 2, cy = h / 2;
  const burst = 1 + 0.22 * (1 - easeOutCubic(entranceMs / 900));
  // The ring frames the words: wide → a broad horizontal ellipse, vertical → an upright one.
  const R = (wide ? 400 : 390) * burst, r = wide ? 26 : 22;
  const flat = wide ? 0.62 : 0.6; // minor/major axis ratio from the tilt
  const spin = (filmMs / 1000) * 0.22;
  const sec = filmMs / 1000;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0 }}>
      {STARS.map((s, i) => (
        <circle key={`s${i}`} cx={s.x * w} cy={s.y * h} r={s.s} fill="#ffffff" opacity={0.18 + 0.22 * (0.5 + 0.5 * Math.sin(sec * 1.3 + s.p))} />
      ))}
      {RING.map((p, i) => {
        const u = p.u + spin;
        const rr = R + r * Math.cos(p.v);
        const major = rr * Math.cos(u);
        const minor = rr * Math.sin(u) * flat + r * Math.sin(p.v) * 0.8;
        const x = wide ? cx + major : cx + minor;
        const y = wide ? cy + minor : cy + major;
        const front = (Math.sin(u) + 1) / 2; // 0 back … 1 front
        const fill = p.c < 0.68 ? "#ffffff" : p.c < 0.88 ? "var(--accent-bright)" : "var(--second-bright)";
        return <circle key={i} cx={x} cy={y} r={p.s * (0.6 + 0.7 * front)} fill={fill} opacity={0.25 + 0.6 * front} />;
      })}
    </svg>
  );
}
