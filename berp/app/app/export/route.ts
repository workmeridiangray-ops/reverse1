import { createClient } from "@/lib/supabase/server";
import { EXPORT_COLUMNS, EXPORT_ORDER, EXPORT_TABLES } from "@/lib/rules/export";
import { requireCtx } from "@/lib/session";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
/** Everything the company owns, as one JSON object per line. Owner only; works while the workspace is read-only or closing. */
export async function GET() {
  const ctx = await requireCtx(); if (ctx.role !== "owner") return new Response("Only the owner can export", { status: 403 });
  const sb = await createClient(), enc = new TextEncoder();
  const body = new ReadableStream({ async start(c) {
    try {
      c.enqueue(enc.encode(JSON.stringify({ export: "BERP", company: ctx.tenant.name, at: new Date().toISOString(), tables: EXPORT_TABLES.length }) + "\n"));
      for (const t of EXPORT_TABLES) for (let from = 0; ; from += 500) {
        let q = sb.from(t).select(EXPORT_COLUMNS[t] ?? "*").eq(t === "tenants" ? "id" : "tenant_id", ctx.tenant.id); for (const o of EXPORT_ORDER[t] ?? ["id"]) q = q.order(o);
        const { data, error } = await q.range(from, from + 499); if (error) throw new Error(`${t}: ${error.message}`);
        for (const row of data) c.enqueue(enc.encode(JSON.stringify({ table: t, row }) + "\n")); if (data.length < 500) break;
      }
      c.enqueue(enc.encode(JSON.stringify({ complete: true }) + "\n")); c.close();
    } catch (e) { c.error(e); }
  } });
  return new Response(body, { headers: { "content-type": "application/x-ndjson", "content-disposition": `attachment; filename="berp-export-${new Date().toISOString().slice(0, 10)}.ndjson"` } });
}
