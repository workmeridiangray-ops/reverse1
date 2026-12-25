import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead, Badge, Empty } from "@/components/ui";
import { ActionForm, Field } from "@/components/ActionForm";
import { putawayAction } from "../../extras-actions";
export default async function Putaway() {
  const ctx = await requireTenant("inventory.view"); const can = ctx.perms.has("inventory.post") && !ctx.readOnlyReason;
  const d = await withTenantSystem(ctx.tenant.id, async (db) => ({ rows: (await db.query("select p.*, g.number gnum, g.warehouse_id, b.code bin from putaways p join goods_receipts g on g.id=p.receipt_id and g.tenant_id=p.tenant_id left join bins b on b.id=p.bin_id and b.tenant_id=p.tenant_id where p.tenant_id=$1 order by (p.status='pending') desc, g.created_at desc limit 60", [ctx.tenant.id])).rows, bins: (await db.query("select id, warehouse_id, code from bins where tenant_id=$1 and status='active' order by code", [ctx.tenant.id])).rows }));
  return (<><PageHead title="Putaway" crumbs={[["Inventory"], ["Putaway"]]} sub="Every goods receipt creates a putaway task: record the bin where it was shelved (add bins under Master data → Warehouses)." />
    <div className="card flush">{d.rows.length === 0 ? <Empty title="Nothing to put away" /> : <div className="tablewrap"><table className="stack-sm"><thead><tr><th>Receipt</th><th>Status</th><th>Bin</th><th></th></tr></thead><tbody>
      {d.rows.map((p: any) => <tr key={p.id}><td data-label="Receipt">{p.gnum}</td><td data-label="Status"><Badge status={p.status === "done" ? "done" : "pending"} label={p.status} /></td><td data-label="Bin">{p.bin ?? "—"}</td><td>{can && p.status === "pending" && <ActionForm action={putawayAction.bind(null, p.id)} submit="Put away"><Field name="bin_id" label="Bin" type="select"><option value="">Choose…</option>{d.bins.filter((b: any) => b.warehouse_id === p.warehouse_id).map((b: any) => <option key={b.id} value={b.id}>{b.code}</option>)}</Field></ActionForm>}</td></tr>)}</tbody></table></div>}</div></>);
}
