import type { ReactNode } from "react"; import { Badge } from "@/components/ui/Badge"; import { DateText } from "@/components/ui/Format"; import { EmptyState } from "@/components/ui/Layout"; import type { CalendarEvent, Notice } from "@/lib/notices";
const WHO: Record<string, string> = { all: "Everyone", students: "Students", staff: "Staff" };
export function NoticeList({ items, actions }: { items: Notice[]; actions?: (n: Notice) => ReactNode }) {
  if (!items.length) return <EmptyState title="No notices">New notices appear here and in your notifications.</EmptyState>;
  return (<ul className="divide-y divide-line">{items.map((n) => (<li key={n.id} className="py-3"><div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold">{n.title}</h3>{actions?.(n)}</div><p className="whitespace-pre-wrap text-ink-700">{n.body}</p><p className="mt-1 text-caption text-ink-500">{n.section ?? WHO[n.audience] ?? n.audience} · {n.by ?? "Office"} · <DateText at={n.published_at} />{n.expires_on ? <> · shown until <DateText at={n.expires_on} /></> : null}</p></li>))}</ul>);
}
export function CalendarList({ items, actions }: { items: CalendarEvent[]; actions?: (e: CalendarEvent) => ReactNode }) {
  if (!items.length) return <EmptyState title="Nothing in the calendar yet" />;
  return (<ul className="divide-y divide-line">{items.map((e, i) => (<li key={e.id || `t${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b><DateText at={e.starts_on} />{e.ends_on !== e.starts_on ? <> – <DateText at={e.ends_on} /></> : null}</b> {e.title}</span><span className="flex items-center gap-2"><Badge status={e.kind} size="sm" />{e.id ? actions?.(e) : null}</span></li>))}</ul>);
}
