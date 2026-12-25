import Link from "next/link";
import { withTenantSystem } from "@/lib/db";
import { ActionForm, Field } from "./ActionForm";
import { StatusButton } from "./StatusButton";
import { saveViewAction, deleteViewAction } from "@/app/app/extras-actions";

/** Per-user saved filter views for a list (stored as the URL query). */
export async function SavedViews({ tenantId, userId, scope, current }: { tenantId: string; userId: string; scope: string; current: string }) {
  const rows = await withTenantSystem(tenantId, async (db) => (await db.query("select id, name, query from saved_views where tenant_id=$1 and user_id=$2 and scope=$3 order by name", [tenantId, userId, scope])).rows);
  return (<div className="row" style={{ marginBottom: 12 }} aria-label="Saved views">
    {rows.map((v: any) => <span key={v.id} className="badge info"><Link href={`${scope}?${v.query}`}>{v.name}</Link> <StatusButton className="btn sm ghost" action={deleteViewAction.bind(null, v.id)} label="✕" /></span>)}
    <details><summary className="btn sm">Save current filters</summary><ActionForm action={saveViewAction.bind(null, scope)} submit="Save view" resetOnSuccess guard={false}><input type="hidden" name="query" value={current} /><Field name="name" label="View name" /></ActionForm></details></div>);
}
