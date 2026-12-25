import Link from "next/link";
import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead, Badge, Empty } from "@/components/ui";
import { ActionForm, Field } from "@/components/ActionForm";
import { advancePickAction } from "../../extras-actions";
export default async function Picking() {
  const ctx = await requireTenant("sales.view"); const can = ctx.perms.has("inventory.post") && !ctx.readOnlyReason;
  const rows = await withTenantSystem(ctx.tenant.id, async (db) => (await db.query("select p.*, o.number onum, o.id oid, (select string_agg(i.sku||' × '||(l.reserved_qty/1000.0)::text, ', ') from sales_order_lines l join items i on i.id=l.item_id and i.tenant_id=l.tenant_id where l.order_id=o.id and l.reserved_qty>0) what from pick_lists p join sales_orders o on o.id=p.order_id and o.tenant_id=p.tenant_id where p.tenant_id=$1 and ($2::uuid[] is null or o.branch_id=any($2)) order by p.created_at desc limit 60", [ctx.tenant.id, ctx.membership.branchIds])).rows);
  return (<><PageHead title="Pick & pack" crumbs={[["Fulfilment"], ["Picking"]]} sub="Create a pick list from a confirmed order; if your company requires it (Studio), dispatch is only allowed once it is packed." />
    <div className="card flush">{rows.length === 0 ? <Empty title="No pick lists">Open a confirmed order and choose “Create pick list”.</Empty> : <div className="tablewrap"><table className="stack-sm"><thead><tr><th>Pick list</th><th>Order</th><th>Items</th><th>Status</th><th></th></tr></thead><tbody>
      {rows.map((p: any) => <tr key={p.id}><td data-label="Pick list">{p.number}</td><td data-label="Order"><Link href={`/app/sales/orders/${p.oid}`}>{p.onum}</Link></td><td data-label="Items">{p.what}</td><td data-label="Status"><Badge status={p.status === "packed" || p.status === "dispatched" ? "done" : "pending"} label={p.status + (p.packages ? ` · ${p.packages} pkg` : "")} /></td>
        <td>{can && p.status === "picking" && <ActionForm action={advancePickAction.bind(null, p.id, "picked")} submit="Mark picked"><Field name="bin" label="Picked from (bin/zone)" /></ActionForm>}{can && p.status === "picked" && <ActionForm action={advancePickAction.bind(null, p.id, "packed")} submit="Mark packed"><Field name="packages" label="Number of packages" required /></ActionForm>}</td></tr>)}</tbody></table></div>}</div></>);
}
