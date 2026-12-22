import type { CompanyAuth } from "@/lib/server/auth";
import { rd } from "@/lib/server/read";
import { listViews } from "@/lib/server/svc/views";
import { VIEW_PAGES, viewQuery } from "@/lib/domain/views";
import { saveViewAction, deleteViewAction } from "@/app/app/actions3";
import { ActionForm } from "./ActionForm";
import { Field, Hidden } from "./ui";
/** The signed-in person's saved filters for one list, and a way to save the current ones. Plain links: a full load refills the filter fields. */
export async function SavedViews({ auth, page, sp }: { auth: CompanyAuth; page: string; sp: Record<string, string | undefined> }) {
  if (auth.support) return null;
  const views = await rd(auth, (c) => listViews(c, page)); const now = viewQuery(page, (k) => sp[k]); const current = views.find((v) => v.query === now);
  if (!views.length && !now) return null;
  return <div className="mb-4 flex flex-wrap items-start gap-2 text-sm">
    {views.length > 0 && <nav aria-label="Saved views" className="flex flex-wrap gap-2">{views.map((v) => <a key={v.id} href={`${page}?${v.query}`} aria-current={v === current ? "page" : undefined} className={`btn-sm ${v === current ? "btn-primary" : "btn-secondary"}`}>{v.name}</a>)}</nav>}
    {current && <ActionForm action={deleteViewAction} submit={`Delete view “${current.name}”`} small secondary confirm={`Delete the view “${current.name}”?`} className="-mt-3"><Hidden name="id" value={current.id} /></ActionForm>}
    {now && !current && <details key={now}><summary className="btn-secondary btn-sm cursor-pointer list-none">Save this view</summary><ActionForm action={saveViewAction} submit="Save view" small className="card mt-2 p-3"><Hidden name="page" value={page} />{VIEW_PAGES[page]!.map((k) => <Hidden key={k} name={`f_${k}`} value={sp[k] ?? ""} />)}<Field label="Name" name="name" required hint="Only you see it. An existing name is replaced." /></ActionForm></details>}
  </div>;
}
