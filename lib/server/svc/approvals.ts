import "server-only";
import type { Db } from "../db";
import { UserError } from "../db";
import type { Ctx } from "./ctx";
import { decidePO } from "./procurement";

export const BULK_MAX = 50;
export type BulkResult = { approved: string[]; skipped: { number: string; why: string }[] };
/** Orders waiting for a decision, oldest first, with what the approver needs to judge them. */
export const pendingPOs = async (c: Db) => (await c.query(`select p.id, p.number, p.version, p.created_by, p.created_at, s.name supplier, u.name creator, count(l.id)::int lines, round(coalesce(sum(l.qty*l.unit_price_paise),0))::bigint total, min(l.due_date) due
  from purchase_orders p join suppliers s on s.id=p.supplier_id left join purchase_order_lines l on l.po_id=p.id left join users u on u.id=p.created_by where p.status='pending_approval' group by p.id, s.name, u.name order by p.created_at, p.number limit ${BULK_MAX}`)).rows;
/** Approves each order on its own: one that cannot be approved is reported and never blocks or undoes the others.
 *  `version` is the one the approver saw, so an order that was returned and resubmitted meanwhile is skipped. */
export async function approvePOs(c: Db, x: Ctx, picks: { id: string; version: number }[]): Promise<BulkResult> {
  const uniq = [...new Map(picks.map((p) => [p.id, p])).values()].sort((a, b) => a.id.localeCompare(b.id));   // fixed lock order: two approvers cannot deadlock
  if (!uniq.length) throw new UserError("Select at least one order."); if (uniq.length > BULK_MAX) throw new UserError(`Approve at most ${BULK_MAX} orders at a time.`);
  const out: BulkResult = { approved: [], skipped: [] };
  for (const p of uniq) {
    const po = (await c.query("select number, version from purchase_orders where id=$1 for update", [p.id])).rows[0]; if (!po) { out.skipped.push({ number: "Unknown order", why: "not found" }); continue; }
    if (po.version !== p.version) { out.skipped.push({ number: po.number, why: "changed since you opened the list" }); continue; }
    await c.query("savepoint one_po");
    try { await decidePO(c, x, p.id, true, ""); await c.query("release savepoint one_po"); out.approved.push(po.number); }
    catch (e) { if (!(e instanceof UserError)) throw e; await c.query("rollback to savepoint one_po"); out.skipped.push({ number: po.number, why: e.code === "denied" ? "you created it" : e.message }); }
  }
  out.approved.sort(); out.skipped.sort((a, b) => a.number.localeCompare(b.number)); return out;
}
export const bulkMessage = (r: BulkResult) => `${r.approved.length} approved${r.approved.length ? ` (${r.approved.join(", ")})` : ""}.${r.skipped.length ? ` ${r.skipped.length} not approved: ${r.skipped.map((s) => `${s.number}: ${s.why}`).join("; ")}.` : ""}`;
