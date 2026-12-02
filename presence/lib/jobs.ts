// Render jobs (docs/06-DATA-MODEL.md §7) in Postgres. Plan rules are enforced here.
import { q, q1 } from "./db";
import { fail } from "./http";
import { readyMedia } from "./media";
import { MAX_PHOTOS, PLAN_LIMITS, PLAN_NAMES, type PlanId } from "./plans";
import { fileNameFor, type Questionnaire } from "./script";
import type { PaletteId } from "./palettes";
import type { Format, TemplateId } from "./templates";
import type { User } from "./auth";

export type RenderStatus = "queued" | "rendering" | "done" | "failed" | "expired";

export type JobMedia = { clip?: string; photos?: string[]; logo?: string; font?: string };

export type RenderJob = {
  id: string;
  user_id: string;
  project_id: string;
  status: RenderStatus;
  progress: number;
  progress_step: string;
  palette: PaletteId;
  template: TemplateId;
  mode: "faceless" | "enhanced";
  questionnaire: Questionnaire;
  media: JobMedia;
  file_name: string;
  watermark: boolean;
  priority: number;
  outputs: { wideKey: string; verticalKey: string } | null;
  notes: string[];
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  expires_at: string | null;
};


export const isJobId = (id: string) => /^[0-9a-f-]{36}$/.test(id);

export async function rendersThisMonth(userId: string) {
  const row = await q1<{ n: string }>(
    `SELECT count(*) AS n FROM render_jobs
     WHERE user_id = $1 AND status <> 'failed' AND created_at >= date_trunc('month', now())`,
    [userId],
  );
  return Number(row?.n ?? 0);
}

export async function quotaFor(user: User) {
  const used = await rendersThisMonth(user.id);
  const limit = PLAN_LIMITS[user.plan].rendersPerMonth;
  return { used, limit, remaining: Math.max(0, limit - used) };
}

type CreateInput = {
  palette: PaletteId;
  template: TemplateId;
  questionnaire: Questionnaire;
  photoIds: string[];
  clipId: string | null;
};

export async function createRenderJob(user: User, input: CreateInput) {
  const limits = PLAN_LIMITS[user.plan];

  // One video at a time.
  const active = await q1("SELECT id FROM render_jobs WHERE user_id = $1 AND status IN ('queued', 'rendering') LIMIT 1", [user.id]);
  if (active) fail(409, "Your last video is still rendering. One video at a time — it'll be ready shortly.", { code: "busy", jobId: active.id });

  const { used, limit } = await quotaFor(user);
  if (used >= limit) {
    const next: PlanId | null = user.plan === "free" ? "pro" : user.plan === "pro" ? "executive" : null;
    fail(
      429,
      `You've used all ${limit} videos on ${PLAN_NAMES[user.plan]} this month.` +
        (next ? ` ${PLAN_NAMES[next]} gives you ${PLAN_LIMITS[next].rendersPerMonth}.` : " Your allowance resets on the 1st."),
      { code: "quota", plan: next },
    );
  }

  const media: JobMedia = {};
  if (input.photoIds.length) {
    if (!limits.uploads.photo) fail(403, "Photos are part of Pro.", { code: "upgrade_required", plan: "pro" });
    const photos = (await readyMedia(user.id, input.photoIds.slice(0, MAX_PHOTOS))).filter((m) => m.kind === "photo");
    if (photos.length) media.photos = photos.map((m) => m.id);
  }
  if (input.clipId) {
    if (!limits.uploads.clip) fail(403, "Mode B (record yourself) is part of Executive.", { code: "upgrade_required", plan: "executive" });
    const [clip] = await readyMedia(user.id, [input.clipId]);
    if (clip?.kind === "clip") media.clip = clip.id;
  }
  // Brand assets come from the saved brand, if the plan allows them.
  const brand = await q1<{ logo_media_id: string | null; font_media_id: string | null }>(
    "SELECT logo_media_id, font_media_id FROM brands WHERE user_id = $1",
    [user.id],
  );
  if (brand?.logo_media_id && limits.uploads.logo) media.logo = brand.logo_media_id;
  if (brand?.font_media_id && limits.uploads.font) media.font = brand.font_media_id;

  return (await q1<RenderJob>(
    `INSERT INTO render_jobs (user_id, palette, template, mode, questionnaire, media, file_name, watermark, priority, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
             CASE WHEN $10::int IS NULL THEN NULL ELSE now() + make_interval(days => $10::int) END)
     RETURNING *`,
    [
      user.id,
      input.palette,
      input.template,
      media.clip ? "enhanced" : "faceless",
      JSON.stringify(input.questionnaire),
      JSON.stringify(media),
      fileNameFor(input.questionnaire.topic),
      limits.watermark,
      limits.priority,
      limits.retentionDays,
    ],
  ))!;
}

export async function getJobForUser(id: string, userId: string) {
  if (!isJobId(id)) return null;
  return q1<RenderJob>("SELECT * FROM render_jobs WHERE id = $1 AND user_id = $2", [id, userId]);
}

export async function listJobsForUser(userId: string, limit = 100) {
  return q<RenderJob>("SELECT * FROM render_jobs WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2", [userId, limit]);
}

/** The shape the browser sees. Downloads go through our route so we can check ownership. */
export function publicJob(j: RenderJob) {
  return {
    id: j.id,
    status: j.status,
    progress: j.progress,
    progressStep: j.progress_step,
    palette: j.palette,
    template: j.template,
    mode: j.mode,
    name: j.questionnaire?.name ?? "",
    topic: j.questionnaire?.topic ?? "",
    fileName: j.file_name,
    watermark: j.watermark,
    notes: j.notes,
    error: j.error,
    createdAt: j.created_at,
    finishedAt: j.finished_at,
    expiresAt: j.expires_at,
    outputs:
      j.status === "done" && j.outputs
        ? {
            wideUrl: `/api/renders/${j.id}/download?format=wide`,
            verticalUrl: `/api/renders/${j.id}/download?format=vertical`,
          }
        : undefined,
  };
}
export type PublicJob = ReturnType<typeof publicJob>;

export function outputKey(j: Pick<RenderJob, "id" | "user_id">, format: Format) {
  return `renders/${j.user_id}/${j.id}/${format}.mp4`;
}

// ---------------- worker side ----------------
export async function claimNextJob() {
  return q1<RenderJob>(
    `UPDATE render_jobs SET status = 'rendering', started_at = now(), progress = 1,
            progress_step = 'Reading your answers & script'
     WHERE id = (SELECT id FROM render_jobs WHERE status = 'queued'
                 ORDER BY priority DESC, created_at FOR UPDATE SKIP LOCKED LIMIT 1)
     RETURNING *`,
  );
}

export async function updateJob(id: string, patch: Partial<Pick<RenderJob, "status" | "progress" | "progress_step" | "error" | "notes" | "outputs" | "finished_at">>) {
  const cols = Object.keys(patch);
  if (!cols.length) return;
  const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
  const vals = cols.map((c) => {
    const v = patch[c as keyof typeof patch];
    return c === "outputs" ? JSON.stringify(v) : v;
  });
  await q(`UPDATE render_jobs SET ${sets} WHERE id = $1`, [id, ...vals]);
}

/** Jobs a dead worker left half-done: fail them so the user can retry. */
export async function failStaleJobs(minutes = 30) {
  return q<{ id: string }>(
    `UPDATE render_jobs SET status = 'failed', progress_step = 'Failed',
            error = 'The render was interrupted. Please try again.', finished_at = now()
     WHERE status = 'rendering' AND started_at < now() - make_interval(mins => $1::int) RETURNING id`,
    [minutes],
  );
}

/** Free-plan videos past their retention date. */
export async function expiredJobs() {
  return q<RenderJob>("SELECT * FROM render_jobs WHERE status = 'done' AND expires_at IS NOT NULL AND expires_at < now() LIMIT 50");
}
