// POST /api/renders → { jobId, status } ; GET /api/renders → the user's jobs, newest first.
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { checkOrigin, fail, handle, readJson, str } from "@/lib/http";
import { createRenderJob, listJobsForUser, publicJob } from "@/lib/jobs";
import { isPaletteId } from "@/lib/palettes";
import { TONES, type Questionnaire } from "@/lib/script";
import { isTemplateId } from "@/lib/templates";

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  const user = await requireUser();
  const body = await readJson(request);
  if (!isPaletteId(body.palette)) fail(400, "Unknown palette");
  if (!isTemplateId(body.template)) fail(400, "Unknown template");

  const raw = (body.questionnaire ?? {}) as Record<string, unknown>;
  const questionnaire: Questionnaire = {
    name: str(raw.name, 80),
    role: str(raw.role, 120),
    topic: str(raw.topic, 160),
    tone: TONES.find((t) => t === raw.tone) ?? "Confident & direct",
    strongestPoint: str(raw.strongestPoint, 400) || undefined,
  };
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

  const job = await createRenderJob(user, {
    palette: body.palette,
    template: body.template,
    questionnaire,
    photoIds: ids(body.photoIds),
    clipId: typeof body.clipId === "string" ? body.clipId : null,
  });

  // Generate also saves the look as the user's brand (Task 5: "save it from the studio").
  // Blank name/role never wipe saved ones; the account page is where you clear them.
  await q(
    `INSERT INTO brands (user_id, name, role, palette, template) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET name = COALESCE(NULLIF($2, ''), brands.name),
       role = COALESCE(NULLIF($3, ''), brands.role), palette = $4, template = $5, updated_at = now()`,
    [user.id, questionnaire.name, questionnaire.role, body.palette, body.template],
  );
  return Response.json({ jobId: job.id, status: job.status }, { status: 201 });
});

export const GET = handle(async () => {
  const user = await requireUser();
  return Response.json((await listJobsForUser(user.id)).map(publicJob));
});
