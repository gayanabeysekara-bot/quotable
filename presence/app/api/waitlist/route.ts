// Waitlist sign-ups for paid plans, until payments are switched on.
// Local dev storage: one JSON line per sign-up in .data/waitlist.jsonl.
import { promises as fs } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "@/lib/jobs";

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const PLANS = new Set(["pro", "executive"]);

export async function POST(request: Request) {
  let body: { email?: unknown; plan?: unknown; billing?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const plan = typeof body.plan === "string" ? body.plan : "";
  const billing = body.billing === "yearly" ? "yearly" : "monthly";
  if (!EMAIL_RE.test(email)) return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
  if (!PLANS.has(plan)) return Response.json({ error: "Unknown plan" }, { status: 400 });

  const file = path.join(DATA_DIR, "waitlist.jsonl");
  await fs.mkdir(DATA_DIR, { recursive: true });
  let existing = "";
  try {
    existing = await fs.readFile(file, "utf8");
  } catch {}
  const already = existing.split("\n").some((l) => {
    try {
      return JSON.parse(l).email === email;
    } catch {
      return false;
    }
  });
  if (!already) {
    await fs.appendFile(file, JSON.stringify({ email, plan, billing, foundingMember: true, createdAt: new Date().toISOString() }) + "\n");
  }
  return Response.json({ ok: true, already }, { status: already ? 200 : 201 });
}
