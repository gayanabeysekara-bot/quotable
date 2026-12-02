// Render worker — runs separately from the web server (`npm run worker`).
// Claims queued jobs from Postgres (highest plan priority first), renders the Remotion
// composition (the same <Stage> code as the web player) to 16:9 and 9:16 MP4s, uploads
// them to storage and marks the job done. Safe to run several workers at once.
import { execFile } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const exec = promisify(execFile);
const POLL_MS = 1000;
const MAINTENANCE_MS = 10 * 60e3;
const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || null;

async function main() {
  // Imported after env is loaded.
  const { bundle } = await import("@remotion/bundler");
  const { renderMedia, selectComposition } = await import("@remotion/renderer");
  const jobs = await import("../lib/jobs");
  const { q } = await import("../lib/db");
  const storage = await import("../lib/storage");
  const { RENDER_STEPS } = await import("../lib/script");
  type RenderJob = import("../lib/jobs").RenderJob;
  type Format = import("../lib/templates").Format;
  type Media = import("../lib/media").Media;

  console.log("[worker] bundling Remotion composition…");
  const serveUrl = await bundle({ entryPoint: path.resolve("remotion/index.ts") });
  console.log("[worker] bundle ready, waiting for render jobs…");

  /** Signed URL for a media row, or null (with a note) if the file is gone. */
  async function mediaUrl(m: Media | undefined, label: string, notes: string[]) {
    if (!m) return null;
    if ((await storage.objectSize(m.storage_key)) == null) {
      notes.push(`${label} (${m.file_name}) was missing, so that part used pure motion graphics.`);
      return null;
    }
    return storage.signedDownloadUrl(m.storage_key, { ttlSec: 4 * 3600 });
  }

  async function clipFrames(url: string, fps: number) {
    try {
      const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", url]);
      const sec = Number(stdout.trim());
      return Number.isFinite(sec) && sec > 0 ? Math.floor(sec * fps) : null;
    } catch {
      return null;
    }
  }

  async function renderOne(job: RenderJob) {
    const notes: string[] = [];
    const set = (progress: number, step: number) => jobs.updateJob(job.id, { progress: Math.round(progress), progress_step: RENDER_STEPS[step] });

    // 1. Answers + media (a missing upload never fails the render: fall back to faceless).
    await set(3, 0);
    const ids = [job.media.clip, job.media.logo, job.media.font, ...(job.media.photos ?? [])].filter(Boolean) as string[];
    const rows = ids.length ? await q<Media>("SELECT * FROM media WHERE id = ANY($1::uuid[]) AND user_id = $2", [ids, job.user_id]) : [];
    const byId = (id?: string) => rows.find((r) => r.id === id);

    const photos: string[] = [];
    for (const [i, id] of (job.media.photos ?? []).entries()) {
      const url = await mediaUrl(byId(id), `Photo ${i + 1}`, notes);
      if (url) photos.push(url);
    }
    let clip: { url: string; durationInFrames: number } | null = null;
    if (job.media.clip) {
      const url = await mediaUrl(byId(job.media.clip), "Your clip", notes);
      const frames = url ? await clipFrames(url, 30) : null;
      if (url && frames) clip = { url, durationInFrames: frames };
      else if (url) notes.push("Your clip couldn't be read, so the film used pure motion graphics.");
    }
    const logoUrl = await mediaUrl(byId(job.media.logo), "Your logo", notes);
    const fontUrl = await mediaUrl(byId(job.media.font), "Your brand font", notes);

    const inputProps = {
      questionnaire: job.questionnaire,
      palette: job.palette,
      template: job.template,
      watermark: job.watermark,
      photos,
      clip,
      logoUrl,
      fontUrl,
    };

    // 2–3. Lay out scenes + palette.
    await set(8, 1);
    const ids2: Record<Format, string> = { wide: "PresenceWide", vertical: "PresenceVertical" };
    const comps = await Promise.all(
      (["wide", "vertical"] as Format[]).map((f) => selectComposition({ serveUrl, id: ids2[f], inputProps, browserExecutable })),
    );
    await set(12, 2);

    // 4–5. Render: wide 15→55 ("Animating…"), vertical 55→95 ("Exporting…"), then upload.
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), `presence-${job.id}-`));
    const outputs = { wideKey: jobs.outputKey(job, "wide"), verticalKey: jobs.outputKey(job, "vertical") };
    try {
      const phases: [Format, number, number, number][] = [
        ["wide", 15, 40, 3],
        ["vertical", 55, 40, 4],
      ];
      for (const [i, [format, base, span, step]] of phases.entries()) {
        const out = path.join(tmp, `${format}.mp4`);
        let last = -1;
        let pending: Promise<unknown> = Promise.resolve();
        await renderMedia({
          serveUrl,
          composition: comps[i],
          codec: "h264",
          audioCodec: "aac",
          enforceAudioTrack: true, // silent AAC track when there's no clip (04-TECH-ARCHITECTURE §4)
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
        await storage.putFile(format === "wide" ? outputs.wideKey : outputs.verticalKey, out, "video/mp4");
      }
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }

    await jobs.updateJob(job.id, {
      status: "done",
      progress: 100,
      progress_step: "Done",
      finished_at: new Date().toISOString(),
      outputs,
      notes,
    });
  }

  async function maintenance() {
    for (const { id } of await jobs.failStaleJobs()) console.log(`[worker] marked stale job ${id} as failed`);
    for (const j of await jobs.expiredJobs()) {
      if (j.outputs) {
        await storage.deleteObject(j.outputs.wideKey);
        await storage.deleteObject(j.outputs.verticalKey);
      }
      await q("UPDATE render_jobs SET status = 'expired', outputs = NULL WHERE id = $1", [j.id]);
      console.log(`[worker] expired ${j.id}`);
    }
  }

  let lastMaintenance = 0;
  for (;;) {
    if (Date.now() - lastMaintenance > MAINTENANCE_MS) {
      lastMaintenance = Date.now();
      await maintenance().catch((e) => console.error("[worker] maintenance failed", e));
    }
    const job = await jobs.claimNextJob().catch((e) => {
      console.error("[worker] claim failed", e);
      return null;
    });
    if (!job) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      continue;
    }
    const t0 = Date.now();
    console.log(`[worker] rendering ${job.id} (${job.mode}, ${job.palette}/${job.template}, priority ${job.priority})`);
    try {
      await renderOne(job);
      console.log(`[worker] done ${job.id} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (err) {
      console.error(`[worker] failed ${job.id}`, err);
      await jobs
        .updateJob(job.id, {
          status: "failed",
          progress_step: "Failed",
          error: "The render failed on our side. Please try again — it won't count against your allowance.",
          finished_at: new Date().toISOString(),
        })
        .catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
