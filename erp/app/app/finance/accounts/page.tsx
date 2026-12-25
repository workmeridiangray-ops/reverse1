import Link from "next/link";
import { requireTenant } from "@/lib/auth/session";
import { withTenantSystem } from "@/lib/db";
import { PageHead, Badge } from "@/components/ui";
import { trialBalance } from "@/lib/erp/finance";
import { formatMoney } from "@/lib/money";
import { ActionForm, Field } from "@/components/ActionForm";
import { StatusButton } from "@/components/StatusButton";
import { addAccountAction, retireAccountAction } from "../../extras-actions";
import { withTenantSystem as W } from "@/lib/db";
export default async function Accounts() {
  const ctx = await requireTenant("finance.view");
  const rows = await withTenantSystem(ctx.tenant.id, (db) => trialBalance(db, ctx.tenant.id, "9999-12-31"));
  const meta = new Map<string, any>((await W(ctx.tenant.id, async (db) => (await db.query("select id, system_key, status from accounts where tenant_id=$1", [ctx.tenant.id])).rows)).map((r: any) => [r.id, r]));
  const can = ctx.perms.has("finance.period") && !ctx.readOnlyReason;
  return (<><PageHead title="Chart of accounts" crumbs={[["Finance"], ["Accounts"]]} sub="Posting rules map each document to these accounts. The structure is fixed to keep accounting semantics safe; new accounts need technical review." />
    {can && <details className="drawer"><summary>+ Add account</summary><div><ActionForm action={addAccountAction} submit="Add account" resetOnSuccess><div className="grid g3"><Field name="code" label="Code (4–6 digits)" /><Field name="name" label="Name" /><Field name="type" label="Type" type="select"><option value="expense">Expense</option><option value="income">Income</option><option value="asset">Asset</option><option value="liability">Liability</option><option value="equity">Equity</option></Field></div></ActionForm></div></details>}
    <div className="card flush tablewrap"><table className="stack-sm"><thead><tr><th>Code</th><th>Name</th><th>Type</th><th className="num">Balance</th><th></th></tr></thead><tbody>
      {rows.map((a) => { const bal = ["asset", "expense"].includes(a.type) ? a.debit - a.credit : a.credit - a.debit; return <tr key={a.id}><td data-label="Code">{a.code}</td><td data-label="Name"><Link href={`/app/finance/accounts/${a.id}`}>{a.name}</Link></td><td data-label="Type"><Badge status="draft" label={a.type} /></td><td data-label="Balance" className="num">{formatMoney(bal)}</td><td>{meta.get(a.id)?.status === "retired" ? <Badge status="void" label="retired" /> : can && !meta.get(a.id)?.system_key && bal === 0 ? <StatusButton className="btn sm" action={retireAccountAction.bind(null, a.id)} label="Retire" /> : meta.get(a.id)?.system_key ? <span className="small muted">system</span> : null}</td></tr>; })}</tbody></table></div></>);
}
