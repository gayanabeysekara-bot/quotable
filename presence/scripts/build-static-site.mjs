// Builds the static marketing page (one self-contained HTML file) from the real components.
//   npm run build && npm run site:build   → site-dist/index.html
import { build } from "esbuild";
import { promises as fs } from "node:fs";
import path from "node:path";

const root = path.resolve(".");
const out = path.join(root, "site-dist");

// Compiled CSS (Tailwind + design system) from the Next.js build.
const cssDir = path.join(root, ".next/static/chunks");
const cssFiles = (await fs.readdir(cssDir)).filter((f) => f.endsWith(".css"));
if (!cssFiles.length) throw new Error("Run `npm run build` first (no compiled CSS found).");
let css = "";
for (const f of cssFiles) css += await fs.readFile(path.join(cssDir, f), "utf8");

const result = await build({
  entryPoints: [path.join(root, "site/entry.tsx")],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2020",
  jsx: "automatic",
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
  alias: {
    "next/link": path.join(root, "site/shims/next-link.tsx"),
    "next/navigation": path.join(root, "site/shims/next-navigation.ts"),
  },
  tsconfig: path.join(root, "tsconfig.json"),
  logLevel: "warning",
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Presence by Wellnox Studio</title>
<meta name="description" content="Faceless personal-brand videos for executives. Type the idea, pick your colours, hit generate. Be Presence. Be Present. Be There.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700;800;900&family=Archivo+Expanded:wght@700;800;900&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Kalam:wght@700&display=swap" rel="stylesheet">
<style>${css}
/* The white stage is the brand: always light. */
:root,:root[data-theme=dark]{color-scheme:light}
</style>
</head>
<body>
<div id="root"><noscript>Presence needs JavaScript to play the launch film.</noscript></div>
<script>${js}</script>
</body>
</html>
`;
await fs.mkdir(out, { recursive: true });
await fs.writeFile(path.join(out, "index.html"), html);
console.log(`site-dist/index.html — ${(html.length / 1024).toFixed(0)} KB`);
