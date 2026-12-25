import { createClient } from "@/lib/supabase/server";
import { requireCtx } from "@/lib/session";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
const TABLES = ["branches","warehouses","tax_codes","accounts","customers","suppliers","items","item_units","enquiries","quotations","quotation_lines","sales_orders","sales_order_lines","order_amendments","reservations","dispatches","dispatch_lines","invoices","invoice_lines","payments","payment_allocations","credit_notes","credit_note_lines","refunds","purchase_requests","supplier_quotes","purchase_orders","purchase_order_lines","goods_receipts","goods_receipt_lines","supplier_bills","supplier_returns","stock_movements","stock_lots","stock_transfers","stock_transfer_lines","bins","bin_moves","stock_counts","stock_count_lines","journal_entries","journal_lines","expenses","projects","project_milestones","project_time","project_expenses","project_tasks","departments","employees","leave_requests","attendance","shifts","checklist_items","assets","work_orders","custom_field_defs","document_template_versions","approval_rules","approvals","audit_log"];
/** Everything the company owns, as one JSON object per line. Owner only; works while the workspace is read-only or closing. */
export async function GET() {
  const ctx = await requireCtx(); if (ctx.role !== "owner") return new Response("Only the owner can export", { status: 403 });
  const sb = await createClient(), enc = new TextEncoder(), order: Record<string, string[]> = { attendance: ["employee_id", "day"], accounts: ["id"] };
  const body = new ReadableStream({ async start(c) {
    try {
      c.enqueue(enc.encode(JSON.stringify({ export: "BERP", company: ctx.tenant.name, at: new Date().toISOString(), tables: TABLES.length }) + "\n"));
      for (const t of TABLES) for (let from = 0; ; from += 500) {
        let q = sb.from(t).select("*"); for (const o of order[t] ?? ["id"]) q = q.order(o);
        const { data, error } = await q.range(from, from + 499); if (error) throw new Error(`${t}: ${error.message}`);
        for (const row of data) c.enqueue(enc.encode(JSON.stringify({ table: t, row }) + "\n")); if (data.length < 500) break;
      }
      c.enqueue(enc.encode(JSON.stringify({ complete: true }) + "\n")); c.close();
    } catch (e) { c.error(e); }
  } });
  return new Response(body, { headers: { "content-type": "application/x-ndjson", "content-disposition": `attachment; filename="berp-export-${new Date().toISOString().slice(0, 10)}.ndjson"` } });
}
