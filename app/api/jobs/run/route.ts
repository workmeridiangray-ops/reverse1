import { NextResponse } from "next/server"; import { env } from "@/lib/env"; import { safeEqualHex, sha256 } from "@/lib/crypto"; import { runDueJobs } from "@/lib/jobs"; import "@/lib/job-handlers";
export const dynamic = "force-dynamic";
/** Called by the scheduler (cron every minute) with `Authorization: Bearer $JOBS_SECRET`. */
export async function POST(req: Request) {
  const tok = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!safeEqualHex(sha256(tok), sha256(env.jobsSecret))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  return NextResponse.json(await runDueJobs(25));
}
