// Applies db/migrations/*.sql in order, once each. `npm run db:migrate`
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { Client } from "pg";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("SELECT pg_advisory_lock(727001)");
  await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const dir = path.resolve("db/migrations");
  for (const name of (await fs.readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    console.log(`[migrate] applying ${name}`);
    await client.query("BEGIN");
    try {
      await client.query(await fs.readFile(path.join(dir, name), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
  }
  await client.query("SELECT pg_advisory_unlock(727001)");
  await client.end();
  console.log("[migrate] up to date");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
