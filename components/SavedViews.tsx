import Link from "next/link";
import { rd } from "@/lib/server/read";
import type { CompanyAuth } from "@/lib/server/auth";
import { ActionForm } from "./ActionForm";
import { Hidden, Field } from "./ui";
import { saveViewAction, deleteViewAction } from "@/app/app/actions3";
/** Per-user saved filter sets for a list page. */
export async function SavedViews({ auth, page, query }: { auth: CompanyAuth; page: string; query: string }) {
  const rows = await rd(auth, async (c) => (await c.query("select id, name, query from saved_views where user_id=$1 and page=$2 order by name", [auth.user.id, page])).rows);
  return <div className="mb-4 flex flex-wrap items-center gap-2 text-sm"><span className="text-muted">Saved views:</span>
    {rows.length === 0 && <span className="text-muted">none yet</span>}
    {rows.map((v: any) => <span key={v.id} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1"><Link className="text-brand" href={`${page}${v.query ? "?" + v.query : ""}`}>{v.name}</Link><ActionForm action={deleteViewAction} submit="✕" small secondary className="inline"><Hidden name="id" value={v.id} /></ActionForm></span>)}
    {query && <details><summary className="cursor-pointer text-brand">Save current filters</summary><ActionForm action={saveViewAction} submit="Save" small className="mt-2 w-56"><Hidden name="page" value={page} /><Hidden name="query" value={query} /><Field label="Name" name="name" required /></ActionForm></details>}</div>;
}
