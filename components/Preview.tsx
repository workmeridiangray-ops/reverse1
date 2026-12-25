"use client";
import { useEffect, useRef, useState } from "react";
type Data = { title: string; sub?: string; rows: [string, string][]; href: string } | { error: string };
/** Quick-preview drawer: a short review without leaving the list (and without losing filters or scroll position). */
export function PreviewLink({ kind, id }: { kind: "po" | "so" | "wo"; id: string }) {
  const [open, setOpen] = useState(false); const [data, setData] = useState<Data | null>(null); const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return; setData(null); closeRef.current?.focus();
    const ctl = new AbortController();
    fetch(`/api/preview/${kind}/${id}`, { signal: ctl.signal }).then(async (r) => setData(r.ok ? await r.json() : { error: r.status === 403 ? "You don’t have access to preview this." : "Could not load the preview." })).catch(() => !ctl.signal.aborted && setData({ error: "Could not load the preview. Check your connection." }));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false); window.addEventListener("keydown", esc);
    return () => { ctl.abort(); window.removeEventListener("keydown", esc); };
  }, [open, kind, id]);
  return <>
    <button type="button" onClick={() => setOpen(true)} className="ml-1 rounded border border-line px-2 py-0.5 text-xs text-muted hover:bg-sunken" aria-label="Quick preview">Preview</button>
    {open && <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setOpen(false)}>
      <aside role="dialog" aria-modal="true" aria-label="Preview" className="h-full w-full max-w-md overflow-y-auto bg-surface p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><h2 className="text-lg font-semibold">{data && "title" in data ? data.title : "Loading…"}</h2><button ref={closeRef} onClick={() => setOpen(false)} className="btn-secondary btn-sm" aria-label="Close preview">Close</button></div>
        {!data && <p className="mt-4 text-sm text-muted" role="status">Loading preview…</p>}
        {data && "error" in data && <p className="mt-4 text-sm text-danger" role="alert">{data.error}</p>}
        {data && "title" in data && <><p className="text-sm text-muted">{data.sub}</p><dl className="mt-4 divide-y divide-line text-sm">{data.rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl><a href={data.href} className="btn-primary mt-5">Open full record</a></>}
      </aside></div>}
  </>;
}
