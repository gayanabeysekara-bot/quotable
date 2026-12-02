// Design tokens — copied exactly from 02-DESIGN-SYSTEM.md. Do not change.
export const tokens = {
  bg: "#ffffff",
  ink: "#0a0a0a",
  ink2: "#3f3f46",
  muted: "#71717a",
  line: "#e7e7e4",
  panel: "#fafaf8",
  accent: "#00c853",
  accentBright: "#3dff7a",
  accentInk: "#052e12",
  second: "#ff5c00",
  secondBright: "#ffb03a",
  radius: "18px",
} as const;

export const fonts = {
  headline: '"Archivo Expanded", "Archivo", system-ui, sans-serif',
  body: '"Archivo", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
} as const;

// Exactly the link in 02-DESIGN-SYSTEM.md section 3.
/** Fonts added with the new styles (Whiteboard's marker hand). */
export const GOOGLE_FONTS_STYLES_HREF = "https://fonts.googleapis.com/css2?family=Kalam:wght@700&display=swap";

export const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700;800;900&family=Archivo+Expanded:wght@700;800;900&family=JetBrains+Mono:wght@500;700&display=swap";

/** Film timing (04-TECH-ARCHITECTURE.md section 4). */
export const FPS = 30;
export const SCENE_MS = 4000;
export const SCENE_FRAMES = 120;
export const SCENE_COUNT = 12;
export const TOTAL_FRAMES = SCENE_FRAMES * SCENE_COUNT; // 1440
