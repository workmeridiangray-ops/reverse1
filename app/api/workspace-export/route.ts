import { NextResponse } from "next/server"; import { dbCtx, getAuth, type TenantAuth } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { audit } from "@/lib/audit"; import { rateLimit } from "@/lib/ratelimit";
export const dynamic = "force-dynamic";
const SKIP = new Set(["api_keys", "sessions", "idempotency_keys", "rate_limits", "user_tokens"]); const SECRETISH = /secret|hash|token|password|otp|totp/i;
/** Full institution export as NDJSON ({"table","row"} per line), one table at a time. Owner-level only; secrets and credential-like columns are removed; file CONTENTS are not included, only their metadata. Every download is audited. */
export async function GET() {
  const a = await getAuth(); if (!a?.workspace || !a.membership) return NextResponse.json({ error: "unauthorised" }, { status: 401 }); const t = a as TenantAuth; const p = t.membership.permissions;
  if (!["data.export", "roles.manage", "workspace.manage"].every((x) => p.includes(x))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  try { await rateLimit(`wsexport:${t.workspace.id}`, 3, 3600); } catch { return NextResponse.json({ error: "Export limit reached; try again in an hour." }, { status: 429 }); }
  const tables = await run(dbCtx(t), async (tx) => { const r = await tx.q<{ t: string }>("select c.table_name as t from information_schema.columns c join information_schema.tables x on x.table_name=c.table_name and x.table_schema=c.table_schema and x.table_type='BASE TABLE' where c.table_schema='public' and c.column_name='tenant_id' order by 1"); await audit(tx, t.workspace.id, { userId: t.user.id, name: t.user.fullName }, "workspace.exported", "tenant", t.workspace.id, { tables: r.length }); return r.map((x) => x.t).filter((n) => !SKIP.has(n)); });
  const enc = new TextEncoder(); let i = 0;
  const stream = new ReadableStream({ async pull(ctrl) {
    // A pull that enqueues nothing is never called again, so keep going until something is written or all tables are done.
    if (i === 0) ctrl.enqueue(enc.encode(JSON.stringify({ export: "campusrun-workspace", workspace: t.workspace.name, slug: t.workspace.slug, at: new Date().toISOString(), note: "File contents are not included; only file records." }) + "\n"));
    while (i < tables.length) {
      const name = tables[i++]!; const rows = await run(dbCtx(t), (tx) => tx.q<{ j: Record<string, unknown> }>(`select to_jsonb(x) as j from "${name.replace(/"/g, '""')}" x`)); let out = "";
      for (const r of rows) { const row = Object.fromEntries(Object.entries(r.j).filter(([k]) => !SECRETISH.test(k))); out += JSON.stringify({ table: name, row }) + "\n"; } if (out) { ctrl.enqueue(enc.encode(out)); return; } }
    ctrl.close(); } });
  return new NextResponse(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "content-disposition": `attachment; filename="${t.workspace.slug}-export-${new Date().toISOString().slice(0, 10)}.ndjson"`, "cache-control": "private, no-store" } });
}
