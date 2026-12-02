// POST /api/uploads → { mediaId, url, method, headers }: the browser uploads straight to storage,
// then calls POST /api/uploads/[id]/complete.
import { requireUser } from "@/lib/auth";
import { checkOrigin, fail, handle, readJson, str } from "@/lib/http";
import { isUploadKind, startUpload } from "@/lib/media";

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  const user = await requireUser();
  const body = await readJson(request);
  if (!isUploadKind(body.kind)) fail(400, "Unknown upload type");
  const out = await startUpload(user, body.kind, str(body.fileName, 200), Number(body.size));
  return Response.json(out, { status: 201 });
});
