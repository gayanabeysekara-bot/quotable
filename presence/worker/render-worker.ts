// Render worker — runs separately from the web server (`npm run worker`).
// Picks up queued jobs one at a time, renders the Remotion composition (the same
// <Stage> code as the web player) to 16:9 and 9:16 MP4s, and marks the job done.
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { claimNextJob, outputPath, updateJob, type RenderJob } from "../lib/jobs";
import { RENDER_STEPS } from "../lib/script";
import type { Format } from "../lib/templates";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || null;
const POLL_MS = 1000;

let serveUrl: string | null = null;
async function getBundle() {
  if (!serveUrl) {
    console.log("[worker] bundling Remotion composition…");
    serveUrl = await bundle({ entryPoint: path.resolve("remotion/index.ts") });
    console.log("[worker] bundle ready");
  }
  return serveUrl;
}

async function renderOne(job: RenderJob) {
  const set = (progress: number, step: number) =>
    updateJob(job.id, { progress: Math.round(progress), progressStep: RENDER_STEPS[step] });

  await set(3, 0);
  const url = await getBundle();
  const inputProps = { questionnaire: job.questionnaire, palette: job.palette, template: job.template };

  await set(8, 1);
  const compositions: Record<Format, string> = { wide: "PresenceWide", vertical: "PresenceVertical" };
  const comps = await Promise.all(
    (["wide", "vertical"] as Format[]).map((f) =>
      selectComposition({ serveUrl: url, id: compositions[f], inputProps, browserExecutable }),
    ),
  );
  await set(12, 2);

  // wide: 15→55 ("Animating…"), vertical: 55→97 ("Exporting…")
  const phases: [Format, number, number, number][] = [
    ["wide", 15, 40, 3],
    ["vertical", 55, 42, 4],
  ];
  for (const [i, [format, base, span, step]] of phases.entries()) {
    const out = outputPath(job.id, format);
    await fs.mkdir(path.dirname(out), { recursive: true });
    let last = -1;
    let pending: Promise<unknown> = Promise.resolve();
    await renderMedia({
      serveUrl: url,
      composition: comps[i],
      codec: "h264",
      audioCodec: "aac",
      enforceAudioTrack: true, // silent AAC track in v1 (04-TECH-ARCHITECTURE.md §4)
      outputLocation: out,
      inputProps,
      browserExecutable,
      onProgress: ({ progress }) => {
        const p = Math.floor(base + progress * span);
        if (p >= last + 2) {
          last = p;
          pending = pending.then(() => set(p, step)).catch(() => {});
        }
      },
    });
    await pending;
  }

  await updateJob(job.id, {
    status: "done",
    progress: 100,
    progressStep: "Done",
    finishedAt: new Date().toISOString(),
    outputs: {
      wideUrl: `/api/renders/${job.id}/download?format=wide`,
      verticalUrl: `/api/renders/${job.id}/download?format=vertical`,
    },
  });
}

async function main() {
  console.log("[worker] waiting for render jobs…");
  await getBundle();
  for (;;) {
    const job = await claimNextJob();
    if (!job) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      continue;
    }
    const t0 = Date.now();
    console.log(`[worker] rendering ${job.id} (${job.palette}/${job.template})`);
    try {
      await renderOne(job);
      console.log(`[worker] done ${job.id} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (err) {
      console.error(`[worker] failed ${job.id}`, err);
      await updateJob(job.id, {
        status: "failed",
        progressStep: "Failed",
        error: err instanceof Error ? err.message.slice(0, 500) : String(err),
        finishedAt: new Date().toISOString(),
      }).catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
