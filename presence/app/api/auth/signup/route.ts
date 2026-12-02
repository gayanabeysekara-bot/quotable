import { createSession, hashPassword } from "@/lib/auth";
import { q1 } from "@/lib/db";
import { checkOrigin, fail, handle, readJson, str } from "@/lib/http";

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export const POST = handle(async (request: Request) => {
  checkOrigin(request);
  const body = await readJson(request);
  const email = str(body.email, 254).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const name = str(body.name, 80);
  if (!EMAIL_RE.test(email)) fail(400, "Please enter a valid email address.");
  if (password.length < 10) fail(400, "Use a password of at least 10 characters.");
  if (password.length > 200) fail(400, "That password is too long.");

  const user = await q1<{ id: string }>(
    "INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id",
    [email, await hashPassword(password), name],
  );
  if (!user) fail(409, "There's already an account with that email. Log in instead.", { code: "exists" });
  // Every account starts with a brand: the launch look, their name.
  await q1("INSERT INTO brands (user_id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING", [user.id, name]);
  await createSession(user.id);
  return Response.json({ ok: true }, { status: 201 });
});
