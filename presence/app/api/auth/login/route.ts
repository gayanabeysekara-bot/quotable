import { burnPasswordCheck, checkLoginRate, clearLoginFailures, createSession, recordLoginFailure, verifyPassword } from "@/lib/auth";
import { q1 } from "@/lib/db";
import { checkOrigin, fail, handle, readJson, str } from "@/lib/http";

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  const body = await readJson(request);
  const email = str(body.email, 254).toLowerCase();
  const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const key = `${email}|${ip}`;
  checkLoginRate(key);

  const user = await q1<{ id: string; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = $1", [email]);
  const ok = user ? await verifyPassword(password, user.password_hash) : (await burnPasswordCheck(password), false);
  if (!user || !ok) {
    recordLoginFailure(key);
    fail(401, "That email and password don't match.");
  }
  clearLoginFailures(key);
  await createSession(user.id);
  return Response.json({ ok: true });
});
