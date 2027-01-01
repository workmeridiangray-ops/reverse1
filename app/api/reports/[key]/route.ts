import { NextResponse } from "next/server"; import { dbCtx, getAuth, type TenantAuth } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { audit } from "@/lib/audit"; import { reportsFor, runReport, toCsv } from "@/lib/reports"; import { today } from "@/lib/rules/time";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const a = await getAuth(); if (!a?.workspace || !a.membership) return NextResponse.json({ error: "unauthorised" }, { status: 401 }); const t = a as TenantAuth; const p = t.membership.permissions;
  if (!p.includes("reports.read") || !p.includes("reports.export")) return NextResponse.json({ error: "forbidden" }, { status: 403 }); const key = (await params).key; const rep = reportsFor(t).find((x) => x.key === key); if (!rep) return NextResponse.json({ error: "not found" }, { status: 404 });
  const csv = await run(dbCtx(t), async (tx) => { const rows = await runReport(tx, t, rep); await audit(tx, t.workspace.id, { userId: t.user.id, name: t.user.fullName }, "report.exported", "report", rep.key, { rows: rows.length }); return toCsv(rep.cols, rows); });
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${rep.key}-${today()}.csv"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
