import { NextResponse } from "next/server"; import { asSystem } from "@/lib/db";
export const dynamic = "force-dynamic";
/** Liveness + database readiness for load balancers and uptime monitors. */
export async function GET() { try { const r = await asSystem((tx) => tx.one<{ dead: number }>("select (select count(*) from jobs where status='dead')::int as dead")); return NextResponse.json({ status: "ok", db: "up", deadJobs: r.dead, time: new Date().toISOString() }); } catch { return NextResponse.json({ status: "degraded", db: "down" }, { status: 503 }); } }
