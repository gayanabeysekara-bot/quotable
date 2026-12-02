import { connection } from "next/server";
import { createJob, listJobs, rendersToday } from "@/lib/jobs";
import { fileNameFor, TONES, type Questionnaire } from "@/lib/script";
import { isPaletteId } from "@/lib/palettes";
import { isTemplateId } from "@/lib/templates";

// No auth yet (Task 5). Every request is the single local dev user.
const DEV_USER = "local-dev-user";
const DAILY_LIMIT = Number(process.env.PRESENCE_DAILY_RENDER_LIMIT ?? 5);

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { palette, template } = body;
  if (!isPaletteId(palette)) return Response.json({ error: "Unknown palette" }, { status: 400 });
  if (!isTemplateId(template)) return Response.json({ error: "Unknown template" }, { status: 400 });

  const q = (body.questionnaire ?? {}) as Record<string, unknown>;
  const tone = TONES.find((t) => t === q.tone) ?? "Confident & direct";
  const questionnaire: Questionnaire = {
    name: str(q.name, 80),
    role: str(q.role, 120),
    topic: str(q.topic, 160),
    tone,
    strongestPoint: str(q.strongestPoint, 400) || undefined,
  };

  if ((await rendersToday(DEV_USER)) >= DAILY_LIMIT) {
    return Response.json({ error: `Daily limit reached (${DAILY_LIMIT} renders per day).` }, { status: 429 });
  }

  const job = await createJob({
    projectId: str(body.projectId, 64) || "launch-film",
    userId: DEV_USER,
    palette,
    template,
    mode: "faceless",
    questionnaire,
    mediaIds: [],
    fileName: fileNameFor(questionnaire.topic),
  });
  return Response.json({ jobId: job.id, status: job.status }, { status: 201 });
}

export async function GET() {
  await connection();
  return Response.json(await listJobs(DEV_USER));
}
