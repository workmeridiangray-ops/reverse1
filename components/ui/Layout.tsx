import Link from "next/link";
import type { ReactNode } from "react";
export function PageHeader({ title, description, actions, eyebrow, back }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode; back?: { href: string; label: string } }) {
  return (<header className="mb-6 flex flex-wrap items-end justify-between gap-4"><div className="min-w-0">
    {back ? <Link href={back.href} className="mb-1 inline-flex items-center gap-1 text-sm text-ink-500 no-underline hover:text-brand-700">‹ {back.label}</Link> : null}
    {eyebrow ? <p className="text-caption font-semibold uppercase tracking-wide text-ink-500">{eyebrow}</p> : null}
    <h1 className="text-heading font-semibold">{title}</h1>{description ? <div className="mt-1 max-w-prose text-base text-ink-500">{description}</div> : null}</div>
    {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}</header>);
}
export function Card({ title, actions, children, className = "", id, flush }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string; id?: string; flush?: boolean }) {
  const hid = title ? `h-${(id ?? title).toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : undefined;
  return (<section aria-labelledby={hid} id={id} className={`rounded-lg border border-line bg-surface shadow-card ${className}`}>
    {title || actions ? <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">{title ? <h2 id={hid} className="text-lg font-semibold">{title}</h2> : <span />}{actions}</div> : null}
    <div className={flush ? "" : "p-5"}>{children}</div></section>);
}
export function Alert({ tone = "info", title, children }: { tone?: "info" | "danger" | "warn" | "ok"; title?: string; children?: ReactNode }) {
  const s = { info: "bg-info-bg text-info-fg border-info-line", danger: "bg-danger-bg text-danger-fg border-danger-line", warn: "bg-warn-bg text-warn-fg border-warn-line", ok: "bg-ok-bg text-ok-fg border-ok-line" }[tone];
  return (<div role={tone === "danger" ? "alert" : "status"} className={`flex gap-3 rounded border px-4 py-3 ${s}`}><span aria-hidden="true" className="font-bold">{tone === "ok" ? "✓" : tone === "info" ? "i" : "!"}</span><div className="min-w-0">{title ? <p className="font-semibold">{title}</p> : null}{children ? <div className="text-sm">{children}</div> : null}</div></div>);
}
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (<div className="rounded border border-dashed border-line-strong bg-canvas px-6 py-10 text-center"><p className="text-lg font-semibold text-ink-700">{title}</p>{children ? <div className="mx-auto mt-1 max-w-prose text-ink-500">{children}</div> : null}{action ? <div className="mt-4 flex justify-center">{action}</div> : null}</div>);
}
export function DefinitionList({ items }: { items: Array<[string, ReactNode]> }) {
  return (<dl className="grid grid-cols-[minmax(7rem,auto)_minmax(0,1fr)] gap-x-6 gap-y-3">{items.map(([k, v]) => (<div key={k} className="contents"><dt className="text-sm font-semibold text-ink-500">{k}</dt><dd className="min-w-0 break-words">{v ?? "—"}</dd></div>))}</dl>);
}
export function Stat({ label, value, hint, href }: { label: string; value: ReactNode; hint?: string; href?: string }) {
  const inner = (<><p className="text-sm text-ink-500">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>{hint ? <p className="mt-0.5 text-caption text-ink-500">{hint}</p> : null}</>);
  const cls = "block rounded-lg border border-line bg-surface p-4 shadow-card";
  return href ? <Link href={href} className={`${cls} no-underline text-ink-900 hover:border-brand-600`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
export function Tabs({ tabs, current }: { tabs: Array<{ href: string; label: string; key: string }>; current: string }) {
  return (<nav aria-label="Sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">{tabs.map((t) => (<Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold no-underline ${t.key === current ? "border-brand-700 text-brand-700" : "border-transparent text-ink-500 hover:text-ink-900"}`}>{t.label}</Link>))}</nav>);
}
