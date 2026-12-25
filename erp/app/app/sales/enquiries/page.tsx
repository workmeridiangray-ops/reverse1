import Link from "next/link";
import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead, Badge, Empty } from "@/components/ui";
import { ActionForm, Field } from "@/components/ActionForm";
import { createEnquiryAction, enquiryStatusAction, setEnquiryStageAction } from "../../extras-actions";
import { customersList, branchesFor } from "@/lib/erp/opts";
export default async function Enquiries() {
  const ctx = await requireTenant("sales.view"); const can = ctx.perms.has("sales.create") && !ctx.readOnlyReason;
  const d = await withTenantSystem(ctx.tenant.id, async (db) => ({ rows: (await db.query("select e.*, c.name customer from enquiries e left join customers c on c.id=e.customer_id and c.tenant_id=e.tenant_id where e.tenant_id=$1 order by e.created_at desc limit 100", [ctx.tenant.id])).rows, custs: await customersList(db, ctx.tenant.id), branches: await branchesFor(db, ctx.tenant.id, ctx.membership.branchIds), stages: (await db.query("select label from custom_statuses where tenant_id=$1 and entity='enquiry' and status='active' order by sort", [ctx.tenant.id])).rows }));
  return (<><PageHead title="Enquiries" crumbs={[["Sales"], ["Enquiries"]]} sub="Log what a customer asked for, then turn it into a quotation." />
    {can && <details className="drawer"><summary>+ Log enquiry</summary><div><ActionForm action={createEnquiryAction} submit="Save enquiry" resetOnSuccess><div className="grid g3"><Field name="customer_id" label="Existing customer" type="select"><option value="">New contact…</option>{d.custs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Field><Field name="contact_name" label="Contact name (if new)" /><Field name="contact_email" label="Contact email" type="email" /></div><Field name="subject" label="What do they need?" required /><Field name="details" label="Details" type="textarea" /></ActionForm></div></details>}
    <div className="card flush">{d.rows.length === 0 ? <Empty title="No enquiries yet" /> : <div className="tablewrap"><table className="stack-sm"><thead><tr><th>Enquiry</th><th>From</th><th>Subject</th><th>Status</th><th></th></tr></thead><tbody>
      {d.rows.map((e: any) => <tr key={e.id}><td data-label="Enquiry">{e.number}</td><td data-label="From">{e.customer ?? e.contact_name}</td><td data-label="Subject">{e.subject}{e.lost_reason && <span className="muted small"> — lost: {e.lost_reason}</span>}</td><td data-label="Status"><Badge status={e.status} />{e.stage && <> <span className="badge info">{e.stage}</span></>}</td>
        <td>{can && ["new", "quoted"].includes(e.status) && <details><summary className="btn sm">Actions</summary>{e.customer_id && <p><Link className="btn sm primary" href={`/app/sales/quotes/new?enquiry=${e.id}&customer=${e.customer_id}`}>Create quotation</Link></p>}{!e.customer_id && <p className="small muted">Create the customer record first to quote.</p>}
          {d.stages.length > 0 && <ActionForm action={setEnquiryStageAction.bind(null, e.id)} submit="Set stage"><Field name="stage" label="Stage" type="select" defaultValue={e.stage ?? ""}><option value="">—</option>{d.stages.map((s: any) => <option key={s.label}>{s.label}</option>)}</Field></ActionForm>}
          <ActionForm action={enquiryStatusAction.bind(null, e.id, "lost")} submit="Mark lost" danger><Field name="reason" label="Why lost?" /></ActionForm></details>}</td></tr>)}</tbody></table></div>}</div></>);
}
