import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead } from "@/components/ui";
import { ActionForm, Field } from "@/components/ActionForm";
import { LineGrid } from "@/components/LineGrid";
import { itemOptions, branchesFor, suppliersList } from "@/lib/erp/opts";
import { createRfqAction } from "../../../extras-actions";
export default async function NewRfq() {
  const ctx = await requireTenant("procurement.create");
  const d = await withTenantSystem(ctx.tenant.id, async (db) => ({ items: await itemOptions(db, ctx.tenant.id, "purchase", true), branches: await branchesFor(db, ctx.tenant.id, ctx.membership.branchIds), sups: await suppliersList(db, ctx.tenant.id) }));
  return (<><PageHead title="New RFQ" crumbs={[["Purchasing"], ["RFQs", "/app/procurement/rfqs"], ["New"]]} />
    <ActionForm action={createRfqAction} submit="Create RFQ"><div className="card"><div className="grid g2"><Field name="branch_id" label="Branch" type="select" required>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Field><Field name="closes_on" label="Quotes due by" type="date" /></div>
      <fieldset className="field"><legend className="f">Invite suppliers (at least two)</legend>{d.sups.map((s) => <label key={s.id} className="row"><input type="checkbox" name="supplier_ids" value={s.id} /> {s.name}</label>)}</fieldset></div>
      <div className="card"><h2>Items to quote</h2><LineGrid items={d.items} mode="qty" showPrice={false} showDiscount={false} /></div></ActionForm></>);
}
