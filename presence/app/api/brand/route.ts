// The user's saved brand (one per user in v1): name, role, palette, template, logo, font.
import { requireUser } from "@/lib/auth";
import { q1 } from "@/lib/db";
import { checkOrigin, fail, handle, readJson, str } from "@/lib/http";
import { getMedia, publicMedia } from "@/lib/media";
import { isPaletteId } from "@/lib/palettes";
import { PLAN_LIMITS, PLAN_NAMES, planFor } from "@/lib/plans";
import { isTemplateId } from "@/lib/templates";

type BrandRow = { name: string; role: string; palette: string; template: string; logo_media_id: string | null; font_media_id: string | null };

async function brandJson(userId: string) {
  const b = await q1<BrandRow>("SELECT * FROM brands WHERE user_id = $1", [userId]);
  if (!b) return null;
  return {
    name: b.name,
    role: b.role,
    palette: b.palette,
    template: b.template,
    logo: await publicMedia(b.logo_media_id ? await getMedia(userId, b.logo_media_id) : null),
    font: await publicMedia(b.font_media_id ? await getMedia(userId, b.font_media_id) : null),
  };
}

export const GET = handle(async () => {
  const user = await requireUser();
  return Response.json({ brand: await brandJson(user.id) });
});

export const PUT = handle(async (request: Request) => {
  checkOrigin(request);
  const user = await requireUser();
  const body = await readJson(request);
  if (!isPaletteId(body.palette)) fail(400, "Unknown palette");
  if (!isTemplateId(body.template)) fail(400, "Unknown template");

  // Logo / font: a ready media id of the right kind, or null to remove.
  const asset = async (field: "logoId" | "fontId", kind: "logo" | "font") => {
    const v = body[field];
    if (v === null || v === undefined || v === "") return null;
    if (!PLAN_LIMITS[user.plan].uploads[kind]) {
      const need = planFor(kind);
      fail(403, `A brand ${kind} is part of ${PLAN_NAMES[need]}.`, { code: "upgrade_required", plan: need });
    }
    const m = await getMedia(user.id, String(v));
    if (!m || m.kind !== kind || m.status !== "ready") fail(400, `That ${kind} upload isn't ready yet.`);
    return m.id;
  };
  const logoId = await asset("logoId", "logo");
  const fontId = await asset("fontId", "font");

  await q1(
    `INSERT INTO brands (user_id, name, role, palette, template, logo_media_id, font_media_id, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (user_id) DO UPDATE SET name = $2, role = $3, palette = $4, template = $5,
       logo_media_id = $6, font_media_id = $7, updated_at = now()`,
    [user.id, str(body.name, 80), str(body.role, 120), body.palette, body.template, logoId, fontId],
  );
  return Response.json({ brand: await brandJson(user.id) });
});
