import { connection } from "next/server";
import { listJobs } from "@/lib/jobs";

export async function GET() {
  await connection();
  return Response.json(await listJobs("local-dev-user"));
}
