// The 3 palettes — exact hex from 02-DESIGN-SYSTEM.md / 06-DATA-MODEL.md. Do not change.
export type PaletteId = "green" | "greenonly" | "orangeonly";

export type Palette = {
  id: PaletteId;
  label: string;
  description: string;
  accent: string;
  accentBright: string;
  accentInk: string;
  second: string;
  secondBright: string;
};

export const PALETTES: Record<PaletteId, Palette> = {
  green: {
    id: "green",
    label: "Highlighter Duo",
    description: "Signal green + hot orange — the launch look",
    accent: "#00c853",
    accentBright: "#3dff7a",
    accentInk: "#052e12",
    second: "#ff5c00",
    secondBright: "#ffb03a",
  },
  greenonly: {
    id: "greenonly",
    label: "Executive Green",
    description: "Green + ink black — calm, corporate, confident",
    accent: "#00c853",
    accentBright: "#3dff7a",
    accentInk: "#052e12",
    second: "#0a0a0a",
    secondBright: "#0a0a0a",
  },
  orangeonly: {
    id: "orangeonly",
    label: "Spotlight Orange",
    description: "Orange + ink black — bold, warm, attention-first",
    accent: "#ff5c00",
    accentBright: "#ffb03a",
    accentInk: "#431407",
    second: "#0a0a0a",
    secondBright: "#0a0a0a",
  },
};

export const PALETTE_IDS: PaletteId[] = ["green", "greenonly", "orangeonly"];

/** CSS custom properties for a palette, for style={...} on any root element. */
export function paletteVars(p: Palette): Record<string, string> {
  return {
    "--accent": p.accent,
    "--accent-bright": p.accentBright,
    "--accent-ink": p.accentInk,
    "--second": p.second,
    "--second-bright": p.secondBright,
  };
}

export function isPaletteId(v: unknown): v is PaletteId {
  return typeof v === "string" && v in PALETTES;
}
