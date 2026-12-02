// Self-hosted copies of the brand fonts for the render worker (no network at render time).
import { continueRender, delayRender } from "remotion";
import "@fontsource/archivo/latin-500.css";
import "@fontsource/archivo/latin-600.css";
import "@fontsource/archivo/latin-700.css";
import "@fontsource/archivo/latin-800.css";
import "@fontsource/archivo/latin-900.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import "@fontsource/kalam/latin-700.css";

const handle = delayRender("Loading brand fonts");
Promise.all([
  ...["500", "600", "700", "800", "900"].map((w) => document.fonts.load(`${w} 16px "Archivo"`)),
  ...["500", "700"].map((w) => document.fonts.load(`${w} 16px "JetBrains Mono"`)),
  document.fonts.load('700 16px "Kalam"'),
])
  .then(() => document.fonts.ready)
  .then(() => continueRender(handle))
  .catch((err) => {
    console.error("Font load failed", err);
    continueRender(handle);
  });
