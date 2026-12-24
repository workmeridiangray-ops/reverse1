import { notFound } from "next/navigation";
import { requirePlatform } from "@/lib/auth/session";
import { withSystem, withTenant } from "@/lib/db";
import { audit } from "@/lib/audit";
import { PageHead, Alert, Badge } from "@/components/ui";
import { formatMoney } from "@/lib/money";
export const dynamic = "force-dynamic";

/** Read-only support view. Only available while the company owner's approval (a support_access row) is live; every view is audited. */
export default async function SupportView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await requirePlatform("support");
  const grant = await withSystem(async (db) => (await db.query("select * from support_access where tenant_id=$1 and staff_user_id=$2 and status='approved' and expires_at > now() order by expires_at desc limit 1", [id, c.user.id])).rows[0]);
  if (!grant) return (<><PageHead title="Support access" /><Alert tone="warn">No active approval from this company. Request access on the company page; the owner must approve it first.</Alert></>);
  const d = await withTenant(id, async (db) => {   // transaction is READ ONLY
    const q = async (s: string) => (await db.query(s)).rows;
    return { orders: await q("select number, status, total_paise, order_date from sales_orders order by created_at desc limit 10"), invoices: await q("select number, status, total_paise, paid_paise, due_date from invoices order by created_at desc limit 10"),
      stock: await q("select i.sku, i.name, b.on_hand, b.reserved from stock_balances b join items i on i.id=b.item_id order by i.sku limit 15"), recon: (await q("select count(*) c from journals where status<>'draft'"))[0] };
  }, { readOnly: true });
  await withSystem((db) => audit(db, { tenantId: id, actorUserId: c.user.id, actorLabel: `${c.user.name} (platform support)`, action: "platform.support_view", reason: grant.reason }));
  return (<><PageHead title="Support view (read-only)" sub={<>Access approved until {new Date(grant.expires_at).toLocaleString("en-IN")} · reason: {grant.reason}</>} />
    <Alert tone="info">This view is logged in the company’s audit trail. It cannot change anything and shows only recent summaries.</Alert>
    <div className="card"><h2>Recent orders</h2>{d.orders.map((o: any) => <p key={o.number}>{o.number} · {o.order_date} · <Badge status={o.status} /> · {formatMoney(o.total_paise)}</p>)}</div>
    <div className="card"><h2>Recent invoices</h2>{d.invoices.map((o: any) => <p key={o.number}>{o.number} · due {o.due_date} · <Badge status={o.status} /> · {formatMoney(o.total_paise)} (paid {formatMoney(o.paid_paise)})</p>)}</div>
    <div className="card"><h2>Stock sample</h2>{d.stock.map((s: any) => <p key={s.sku}>{s.sku} {s.name} · on hand {s.on_hand / 1000} · reserved {s.reserved / 1000}</p>)}<p className="muted small">{d.recon.c} posted journals.</p></div></>);
}
