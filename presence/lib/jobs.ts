// Render-job store. v1 dev implementation: one JSON file per job on local disk,
// MP4s in a local folder. The shape matches RenderJob in 06-DATA-MODEL.md so it can
// be swapped for Postgres + S3 without touching the API or the UI.
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Questionnaire } from "./script";
import type { PaletteId } from "./palettes";
import type { Format, TemplateId } from "./templates";

export type RenderStatus = "queued" | "rendering" | "done" | "failed";

export type RenderJob = {
  id: string;
  projectId: string;
  userId: string;
  status: RenderStatus;
  progress: number; // 0–100
  progressStep: string;
  // Inputs, stored with every render (01-PRD.md 8.3).
  palette: PaletteId;
  template: TemplateId;
  mode: "faceless" | "enhanced";
  questionnaire: Questionnaire;
  mediaIds: string[];
  fileName: string;
  outputs?: { verticalUrl: string; wideUrl: string };
  error?: string;
  createdAt: string;
  finishedAt?: string;
};

export const DATA_DIR = path.resolve(process.env.PRESENCE_DATA_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), ".data"));
const JOBS_DIR = path.join(DATA_DIR, "jobs");
export const RENDERS_DIR = path.join(DATA_DIR, "renders");

const ID_RE = /^[0-9a-f-]{36}$/;
export const isJobId = (id: string) => ID_RE.test(id);

export function outputPath(id: string, format: Format) {
  if (!isJobId(id)) throw new Error("bad job id");
  return path.join(RENDERS_DIR, id, `${format}.mp4`);
}

async function writeJob(job: RenderJob) {
  await fs.mkdir(JOBS_DIR, { recursive: true });
  const file = path.join(JOBS_DIR, `${job.id}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(job, null, 2));
  await fs.rename(tmp, file);
}

export async function createJob(input: Omit<RenderJob, "id" | "status" | "progress" | "progressStep" | "createdAt">) {
  const job: RenderJob = {
    ...input,
    id: randomUUID(),
    status: "queued",
    progress: 0,
    progressStep: "Waiting for the render worker",
    createdAt: new Date().toISOString(),
  };
  await writeJob(job);
  return job;
}

export async function getJob(id: string): Promise<RenderJob | null> {
  if (!isJobId(id)) return null;
  try {
    return JSON.parse(await fs.readFile(path.join(JOBS_DIR, `${id}.json`), "utf8"));
  } catch {
    return null;
  }
}

export async function updateJob(id: string, patch: Partial<RenderJob>) {
  const job = await getJob(id);
  if (!job) throw new Error(`job ${id} not found`);
  const next = { ...job, ...patch };
  await writeJob(next);
  return next;
}

export async function listJobs(userId?: string): Promise<RenderJob[]> {
  let names: string[] = [];
  try {
    names = (await fs.readdir(JOBS_DIR)).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const jobs = (await Promise.all(names.map((n) => getJob(n.replace(/\.json$/, ""))))).filter(Boolean) as RenderJob[];
  return jobs.filter((j) => !userId || j.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Atomically claim the oldest queued job (lock file), for the worker. */
export async function claimNextJob(): Promise<RenderJob | null> {
  const queued = (await listJobs()).filter((j) => j.status === "queued").reverse();
  for (const job of queued) {
    try {
      const fh = await fs.open(path.join(JOBS_DIR, `${job.id}.lock`), "wx");
      await fh.close();
      return updateJob(job.id, { status: "rendering", progress: 1, progressStep: "Reading your answers & script" });
    } catch {
      // someone else has it
    }
  }
  return null;
}

/** Jobs started today by this user — for the per-user render limit. */
export async function rendersToday(userId: string) {
  const today = new Date().toISOString().slice(0, 10);
  return (await listJobs(userId)).filter((j) => j.createdAt.startsWith(today)).length;
}
