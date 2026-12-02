// Uploaded media: photos, logo, brand font, Mode B clip.
import { randomUUID } from "node:crypto";
import { q, q1 } from "./db";
import { fail } from "./http";
import { PLAN_LIMITS, PLAN_NAMES, planFor, type UploadKind } from "./plans";
import { objectSize, signedDownloadUrl, signedUploadUrl } from "./storage";
import type { User } from "./auth";

export type Media = {
  id: string;
  user_id: string;
  kind: UploadKind;
  storage_key: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  status: "pending" | "ready" | "failed";
  created_at: string;
};

const MB = 1024 * 1024;
export const UPLOAD_RULES: Record<UploadKind, { types: Record<string, string>; maxBytes: number; label: string }> = {
  clip: { types: { mp4: "video/mp4", mov: "video/quicktime" }, maxBytes: 500 * MB, label: "MP4 or MOV, up to 500 MB and 2 minutes" },
  photo: { types: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" }, maxBytes: 15 * MB, label: "JPG, PNG or WebP, up to 15 MB" },
  logo: { types: { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" }, maxBytes: 5 * MB, label: "PNG, JPG or WebP, up to 5 MB" },
  font: { types: { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" }, maxBytes: 2 * MB, label: "WOFF2, WOFF, TTF or OTF, up to 2 MB" },
};

export function isUploadKind(v: unknown): v is UploadKind {
  return v === "clip" || v === "photo" || v === "logo" || v === "font";
}

/** Step 1: validate, create a pending row, hand back a direct-to-storage upload URL. */
export async function startUpload(user: User, kind: UploadKind, fileName: string, size: number) {
  if (!PLAN_LIMITS[user.plan].uploads[kind]) {
    const need = planFor(kind);
    fail(403, `${kindLabel(kind)} uploads are part of ${PLAN_NAMES[need]}.`, { code: "upgrade_required", plan: need });
  }
  const rule = UPLOAD_RULES[kind];
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const contentType = rule.types[ext];
  if (!contentType) fail(400, `That file type isn't supported. Use ${rule.label}.`);
  if (!Number.isFinite(size) || size <= 0) fail(400, "That file is empty.");
  if (size > rule.maxBytes) fail(413, `That file is too large. Use ${rule.label}.`);

  const id = randomUUID();
  const safeName = fileName.replace(/[^\w.-]+/g, "_").replace(/^[._]+/, "").slice(-80) || `file.${ext}`;
  const key = `uploads/${user.id}/${id}/${safeName}`;
  await q(
    `INSERT INTO media (id, user_id, kind, storage_key, file_name, content_type, size_bytes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, user.id, kind, key, fileName.slice(0, 200), contentType, size],
  );
  const upload = await signedUploadUrl(key, contentType, rule.maxBytes);
  return { mediaId: id, ...upload };
}

/** Step 2: after the browser uploaded, confirm the object really exists. */
export async function completeUpload(user: User, id: string) {
  const m = await getMedia(user.id, id);
  if (!m) fail(404, "Upload not found");
  if (m.status === "ready") return m;
  const size = await objectSize(m.storage_key);
  if (size == null || size === 0) {
    await q("UPDATE media SET status = 'failed', error = 'file not received' WHERE id = $1", [id]);
    fail(400, `We didn't receive ${m.file_name}. Please try the upload again.`);
  }
  if (size > UPLOAD_RULES[m.kind].maxBytes) {
    await q("UPDATE media SET status = 'failed', error = 'too large' WHERE id = $1", [id]);
    fail(413, `${m.file_name} is too large. Use ${UPLOAD_RULES[m.kind].label}.`);
  }
  return (await q1<Media>("UPDATE media SET status = 'ready', size_bytes = $2 WHERE id = $1 RETURNING *", [id, size]))!;
}

export async function getMedia(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return q1<Media>("SELECT * FROM media WHERE id = $1 AND user_id = $2", [id, userId]);
}

/** Ready media owned by this user, in the order asked for. Unknown / foreign ids are dropped. */
export async function readyMedia(userId: string, ids: string[]) {
  const clean = ids.filter((i) => /^[0-9a-f-]{36}$/.test(i));
  if (!clean.length) return [];
  const rows = await q<Media>("SELECT * FROM media WHERE user_id = $1 AND id = ANY($2::uuid[]) AND status = 'ready'", [userId, clean]);
  return clean.map((i) => rows.find((r) => r.id === i)).filter(Boolean) as Media[];
}

export async function publicMedia(m: Media | null) {
  if (!m) return null;
  return { id: m.id, kind: m.kind, fileName: m.file_name, url: await signedDownloadUrl(m.storage_key) };
}

function kindLabel(kind: UploadKind) {
  return { clip: "Video clip", photo: "Photo", logo: "Logo", font: "Brand font" }[kind];
}
