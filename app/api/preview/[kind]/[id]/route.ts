import { NextResponse } from "next/server";
import { getAuth } from "@/lib/server/auth";
import { can, type Perm } from "@/lib/server/perms";
import { tx } from "@/lib/server/db";
import { formatINR } from "@/lib/domain/money";
export const dynamic = "force-dynamic";
const PERM: Record<string, Perm> = { po: "proc.read", so: "sales.read", wo: "prod.read" };
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const a = await getAuth(); const { kind, id } = await params;
  if (!a || "expired" in a || !a.company || !a.membership) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  const perm = PERM[kind]; if (!perm || !/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!can(a.membership.role, perm)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ctx = { companyId: a.company.id, userId: a.user.id, plantIds: a.membership.plantIds };
  const out = await tx(async (c) => {
    if (kind === "po") { const p = (await c.query("select p.number, p.status, s.name from purchase_orders p join suppliers s on s.id=p.supplier_id where p.id=$1", [id])).rows[0]; if (!p) return null;
      const l = (await c.query("select count(*)::int n, coalesce(sum(qty*unit_price_paise),0) v, coalesce(sum(received_qty),0) r, coalesce(sum(qty),0) q, min(due_date) d from purchase_order_lines where po_id=$1", [id])).rows[0];
      return { title: p.number, sub: p.name, href: `/app/purchasing/${id}`, rows: [["Status", p.status], ["Lines", String(l.n)], ["Value", formatINR(Math.round(Number(l.v)))], ["Received", `${Number(l.r)} / ${Number(l.q)}`], ["First due", String(l.d ?? "—")]] }; }
    if (kind === "so") { const o = (await c.query("select o.number, o.status, cu.name from sales_orders o join customers cu on cu.id=o.customer_id where o.id=$1", [id])).rows[0]; if (!o) return null;
      const l = (await c.query("select count(*)::int n, coalesce(sum(qty),0) q, coalesce(sum(shipped_qty),0) s, min(due_date) d from sales_order_lines where order_id=$1", [id])).rows[0];
      return { title: o.number, sub: o.name, href: `/app/sales/${id}`, rows: [["Status", o.status], ["Lines", String(l.n)], ["Ordered", String(Number(l.q))], ["Shipped", String(Number(l.s))], ["First due", String(l.d ?? "—")]] }; }
    const w = (await c.query("select w.number, w.status, w.qty, w.completed_qty, w.scrap_qty, w.due_date, i.code from work_orders w join items i on i.id=w.item_id where w.id=$1", [id])).rows[0]; if (!w) return null;
    const ops = (await c.query("select count(*) filter (where status='done')::int done, count(*)::int n from wo_operations where work_order_id=$1", [id])).rows[0];
    return { title: w.number, sub: w.code, href: `/app/production/${id}`, rows: [["Status", w.status], ["Good / ordered", `${Number(w.completed_qty)} / ${Number(w.qty)}`], ["Scrap", String(Number(w.scrap_qty))], ["Operations done", `${ops.done} / ${ops.n}`], ["Due", String(w.due_date)]] };
  }, ctx);
  return out ? NextResponse.json(out) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
