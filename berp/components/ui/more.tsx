import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ACCEPT } from "@/lib/rules/files";
import { SubmitButton } from "./SubmitButton";
import { deleteView, removeFile, saveView, uploadFile } from "@/app/app/shared-actions";

export const PAGE = 50;
export const pageOf = (p?: string) => Math.min(Math.max(Math.trunc(Number(p)) || 1, 1), 100000);
/** Supabase range for a page; one extra row tells us whether there is a next page. */
export const rangeOf = (page: number): [number, number] => [(page - 1) * PAGE, page * PAGE];

export function Pager({ page, more, path, params = {}, name = "page" }: { page: number; more: boolean; path: string; params?: Record<string, string | undefined>; name?: string }) {
  if (page === 1 && !more) return null;
  const href = (n: number) => { const u = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])); if (n > 1) u.set(name, String(n)); const s = u.toString(); return path + (s ? `?${s}` : ""); };
  return <nav aria-label="Pages" className="mt-3 flex items-center gap-3 text-sm">{page > 1 && <Link className="btn" href={href(page - 1)}>Previous</Link>}<span className="text-muted">Page {page}</span>{more && <Link className="btn" href={href(page + 1)}>Next</Link>}</nav>;
}

/** Personal shortcuts to the current filters of a list. */
export async function SavedViews({ page, query }: { page: string; query: Record<string, string | undefined> }) {
  const sb = await createClient();
  const { data } = await sb.from("saved_views").select("id,name,query").eq("page", page).order("name");
  const now = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1])).toString();
  if (!data?.length && !now) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm"><span className="text-muted">Saved views:</span>
      {(data ?? []).map((v: any) => <span key={v.id} className="inline-flex items-center gap-1"><Link className="text-brand underline" href={`${page}?${v.query}`}>{v.name}</Link><form action={deleteView}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={page} /><button className="px-1 text-muted" aria-label={`Delete saved view ${v.name}`}>×</button></form></span>)}
      {now && <form action={saveView} className="flex gap-1"><input type="hidden" name="page" value={page} /><input type="hidden" name="query" value={now} /><input name="name" required maxLength={40} placeholder="Name this view" aria-label="Name this view" className="input min-h-0 w-36 py-1" /><button className="btn min-h-0 py-1">Save</button></form>}
    </div>
  );
}

export async function Attachments({ entity, id, back, canAdd }: { entity: string; id: string; back: string; canAdd: boolean }) {
  const sb = await createClient();
  const { data } = await sb.from("attachments").select("id,name,size,created_at").eq("entity", entity).eq("entity_id", id).order("created_at");
  return (
    <section className="mt-8" aria-label="Files"><h2 className="mb-2 font-semibold">Files</h2>
      <ul className="space-y-1 text-sm">{(data ?? []).map((a: any) => <li key={a.id} className="flex items-center gap-3"><a className="text-brand underline" href={`/app/files/${a.id}`}>{a.name}</a><span className="text-muted">{Math.ceil(a.size / 1024)} KB · {String(a.created_at).slice(0, 10)}</span>{canAdd && <form action={removeFile}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="back" value={back} /><button className="text-danger underline" aria-label={`Remove ${a.name}`}>Remove</button></form>}</li>)}{!data?.length && <li className="text-muted">No files.</li>}</ul>
      {canAdd && <form action={uploadFile} className="mt-2 flex flex-wrap items-end gap-2"><input type="hidden" name="entity" value={entity} /><input type="hidden" name="entity_id" value={id} /><input type="hidden" name="back" value={back} /><label className="text-sm">Add a file (up to 3 MB)<input type="file" name="file" required accept={ACCEPT} className="input mt-1 py-2" /></label><SubmitButton variant="plain">Upload</SubmitButton></form>}
    </section>
  );
}
