import { notFound } from "next/navigation";
import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead, Badge, Alert } from "@/components/ui";
import { ActionForm, Field } from "@/components/ActionForm";
import { StatusButton } from "@/components/StatusButton";
import { comparison } from "@/lib/erp/extras";
import { warehousesFor } from "@/lib/erp/opts";
import { rfqQuoteAction, awardRfqAction, cancelRfqAction } from "../../../extras-actions";
import { formatMoney, formatQty } from "@/lib/money";
export default async function RfqDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound(); const ctx = await requireTenant("procurement.view");
  const d = await withTenantSystem(ctx.tenant.id, async (db) => { const r = (await db.query("select * from rfqs where id=$1 and tenant_id=$2 and ($3::uuid[] is null or branch_id=any($3))", [id, ctx.tenant.id, ctx.membership.branchIds])).rows[0]; if (!r) return null; return { r, c: await comparison(db, ctx.tenant.id, id), whs: await warehousesFor(db, ctx.tenant.id, ctx.membership.branchIds), po: r.po_id ? (await db.query("select number from purchase_orders where id=$1", [r.po_id])).rows[0] : null }; });
  if (!d) notFound(); const { r, c } = d; const open = r.status === "open" && !ctx.readOnlyReason;
  return (<><PageHead title={r.number} crumbs={[["Purchasing"], ["RFQs", "/app/procurement/rfqs"], [r.number]]} sub={<Badge status={r.status === "awarded" ? "done" : r.status === "open" ? "pending" : "void"} label={r.status} />}>{open && ctx.perms.has("procurement.create") && <StatusButton action={cancelRfqAction.bind(null, id)} label="Cancel RFQ" confirm="Cancel this RFQ?" />}</PageHead>
    {d.po && <Alert tone="ok">Awarded. Purchase order {d.po.number} created.</Alert>}
    <div className="card flush tablewrap"><table><thead><tr><th>Item</th><th className="num">Qty</th>{c.sups.map((s: any) => <th key={s.id} className="num">{s.name}</th>)}</tr></thead><tbody>
      {c.lines.map((l: any) => { const ps = c.sups.map((s: any) => c.price(l.id, s.id)) as number[]; const min = Math.min(...ps.filter((p) => p !== undefined)); return <tr key={l.id}><td>{l.sku} — {l.name}</td><td className="num">{formatQty(l.qty)}</td>{ps.map((p: any, i: number) => <td key={i} className="num" style={p === min ? { fontWeight: 700, color: "var(--ok)" } : undefined}>{p === undefined ? "—" : formatMoney(p)}</td>)}</tr>; })}</tbody>
      <tfoot><tr><td colSpan={2}>Total (before tax)</td>{c.totals.map((t: any) => <td key={t.id} className="num">{t.total === null ? "incomplete" : formatMoney(t.total)}{c.best === t.id && " ★"}</td>)}</tr><tr><td colSpan={2}>Lead time (days)</td>{c.sups.map((s: any) => <td key={s.id} className="num">{s.lead_time_days ?? "—"}</td>)}</tr></tfoot></table></div>
    <p className="small muted">★ lowest complete total. Green = lowest unit price per line.</p>
    {open && ctx.perms.has("procurement.create") && c.sups.map((s: any) => <details className="drawer" key={s.id}><summary>Enter / update quotation from {s.name} {s.responded_at && <Badge status="done" label="received" />}</summary><div><ActionForm action={rfqQuoteAction.bind(null, id, s.id)} submit="Save quotation"><div className="grid g3">{c.lines.map((l: any) => <Field key={l.id} name={`price_${l.id}`} label={`${l.name} — unit cost ₹`} defaultValue={c.price(l.id, s.id) !== undefined ? ((c.price(l.id, s.id) as number) / 100).toFixed(2) : ""} />)}<Field name="lead" label="Lead time (days)" defaultValue={s.lead_time_days ?? ""} /><Field name="note" label="Note" defaultValue={s.note ?? ""} /></div></ActionForm></div></details>)}
    {open && ctx.perms.has("procurement.approve") && <div className="card"><h2>Award</h2><p className="muted small">Creates a draft purchase order at the quoted prices. Choosing a supplier that isn’t the lowest total needs a reason.</p>
      {c.sups.filter((s: any) => c.totals.find((t: any) => t.id === s.id)?.total !== null).map((s: any) => <details key={s.id}><summary className="btn sm">Award to {s.name}</summary><ActionForm action={awardRfqAction.bind(null, id, s.id)} submit={`Award to ${s.name}`}><Field name="warehouse_id" label="Receive into" type="select" required>{d.whs.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Field><Field name="reason" label={c.best === s.id ? "Note (optional)" : "Reason for not choosing the lowest"} /></ActionForm></details>)}</div>}</>);
}
