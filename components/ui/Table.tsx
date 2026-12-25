import Link from "next/link";
import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
export function Table({ caption, children }: { caption: string; children: ReactNode }) { return (<div className="relative overflow-x-auto" role="region" aria-label={caption} tabIndex={0}><table className="w-full border-collapse text-left text-sm"><caption className="sr-only">{caption}</caption>{children}</table></div>); }
export function Th({ children, className = "", right, ...r }: ThHTMLAttributes<HTMLTableCellElement> & { right?: boolean }) { return <th scope="col" className={`whitespace-nowrap border-b border-line bg-sunken px-3 py-2 text-caption font-semibold uppercase tracking-wide text-ink-500 ${right ? "text-right" : ""} ${className}`} {...r}>{children}</th>; }
export function Td({ children, className = "", right, ...r }: TdHTMLAttributes<HTMLTableCellElement> & { right?: boolean }) { return <td className={`border-b border-line px-3 py-2.5 align-middle ${right ? "text-right tabular-nums" : ""} ${className}`} {...r}>{children}</td>; }
export function SortTh({ label, field, sp, base, right }: { label: string; field: string; sp: Record<string, string | undefined>; base: string; right?: boolean }) {
  const cur = sp.sort ?? ""; const dir = sp.dir === "desc" ? "desc" : "asc"; const next = cur === field && dir === "asc" ? "desc" : "asc";
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); qs.set("sort", field); qs.set("dir", next); qs.delete("page");
  return (<Th right={right} aria-sort={cur === field ? (dir === "asc" ? "ascending" : "descending") : undefined}><Link href={`${base}?${qs}`} className="text-ink-500 no-underline hover:text-brand-700">{label}{cur === field ? (dir === "asc" ? " ↑" : " ↓") : ""}</Link></Th>);
}
export function Pager({ page, pages, base, sp, total }: { page: number; pages: number; base: string; sp: Record<string, string | undefined>; total: number }) {
  const href = (p: number) => { const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); qs.set("page", String(p)); return `${base}?${qs}`; };
  return (<nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2 text-sm text-ink-500"><span>{total.toLocaleString("en-IN")} record{total === 1 ? "" : "s"} · page {page} of {Math.max(1, pages)}</span>
    <span className="flex gap-2">{page > 1 ? <Link href={href(page - 1)} className="inline-flex min-h-touch items-center rounded border border-line px-3 no-underline">‹ Previous</Link> : null}{page < pages ? <Link href={href(page + 1)} className="inline-flex min-h-touch items-center rounded border border-line px-3 no-underline">Next ›</Link> : null}</span></nav>);
}
export const pageParams = (sp: Record<string, string | undefined>, size = 20) => { const page = Math.max(1, Number(sp.page) || 1); return { page, size, offset: (page - 1) * size }; };
