import Link from "next/link";
import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead, Badge, Empty } from "@/components/ui";
export default async function Rfqs() {
  const ctx = await requireTenant("procurement.view");
  const rows = await withTenantSystem(ctx.tenant.id, async (db) => (await db.query("select r.*, (select count(*) from rfq_invites i where i.rfq_id=r.id) invited, (select count(*) from rfq_invites i where i.rfq_id=r.id and responded_at is not null) responded from rfqs r where r.tenant_id=$1 and ($2::uuid[] is null or r.branch_id=any($2)) order by r.created_at desc limit 100", [ctx.tenant.id, ctx.membership.branchIds])).rows);
  return (<><PageHead title="Requests for quotation" crumbs={[["Purchasing"], ["RFQs"]]}>{ctx.perms.has("procurement.create") && <Link className="btn primary" href="/app/procurement/rfqs/new">New RFQ</Link>}</PageHead>
    <div className="card flush">{rows.length === 0 ? <Empty title="No RFQs" /> : <div className="tablewrap"><table className="stack-sm"><thead><tr><th>RFQ</th><th>Closes</th><th>Quotes in</th><th>Status</th></tr></thead><tbody>{rows.map((r: any) => <tr key={r.id}><td data-label="RFQ"><Link href={`/app/procurement/rfqs/${r.id}`}>{r.number}</Link></td><td data-label="Closes">{r.closes_on ?? "—"}</td><td data-label="Quotes in">{r.responded}/{r.invited}</td><td data-label="Status"><Badge status={r.status === "awarded" ? "done" : r.status === "open" ? "pending" : "void"} label={r.status} /></td></tr>)}</tbody></table></div>}</div></>);
}
