// Email + password accounts with database sessions (httpOnly cookie).
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { q, q1 } from "./db";
import { fail } from "./http";
import type { PlanId } from "./plans";

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_COOKIE = "presence_session";
const SESSION_DAYS = 30;

function scrypt(pw: string, salt: Buffer, len: number): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCb(pw, salt, len, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))));
}

export type User = {
  id: string;
  email: string;
  name: string;
  plan: PlanId;
  founding_member: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  subscription_status: string | null;
  created_at: string;
};

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return ["scrypt", salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [algo, saltB64, keyB64] = stored.split("$");
  if (algo !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const key = await scrypt(pw, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(key, expected);
}

// Spend the same time on unknown emails, so login timing doesn't reveal accounts.
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(pw: string) {
  dummyHash ??= hashPassword("not-a-real-password");
  await verifyPassword(pw, await dummyHash);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await q("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [sha256(token), userId, expires]);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    expires,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await q("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  jar.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

const USER_COLS =
  "u.id, u.email, u.name, u.plan, u.founding_member, u.stripe_customer_id, u.stripe_subscription_id, u.subscription_status, u.created_at";

export async function currentUser(): Promise<User | null> {
  await connection(); // per-request: never prerender a session lookup
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return q1<User>(
    `SELECT ${USER_COLS} FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) fail(401, "Please log in first.", { code: "login_required" });
  return user;
}

export async function getUserById(id: string) {
  return q1<User>(`SELECT ${USER_COLS} FROM users u WHERE u.id = $1`, [id]);
}

// --- Brute-force protection (in memory, per web process) ---
const attempts = new Map<string, { n: number; until: number }>();
export function checkLoginRate(key: string) {
  const a = attempts.get(key);
  if (a && a.n >= 8 && a.until > Date.now()) fail(429, "Too many attempts. Please wait 15 minutes and try again.");
}
export function recordLoginFailure(key: string) {
  const a = attempts.get(key);
  const n = a && a.until > Date.now() ? a.n + 1 : 1;
  attempts.set(key, { n, until: Date.now() + 15 * 60e3 });
}
export function clearLoginFailures(key: string) {
  attempts.delete(key);
}
