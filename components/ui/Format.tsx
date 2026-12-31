import { formatMoney } from "@/lib/rules/money"; import { TZ } from "@/lib/rules/time";
export function Money({ minor, className = "" }: { minor: number; className?: string }) { return <span className={`tabular-nums ${minor < 0 ? "text-danger-fg" : ""} ${className}`}>{formatMoney(minor)}</span>; }

export function DateText({ at }: { at: Date | string | null | undefined }) {
  if (!at) return <span className="text-ink-500">—</span>;
  const dateOnly = typeof at === "string" && at.length === 10; const d = typeof at === "string" ? new Date(dateOnly ? at + "T00:00:00Z" : at) : at;
  return <time dateTime={d.toISOString()}>{new Intl.DateTimeFormat("en-GB", { timeZone: dateOnly ? "UTC" : TZ, day: "numeric", month: "short", year: "numeric" }).format(d)}</time>;
}
export function DateTimeText({ at }: { at: Date | string | null | undefined }) {
  if (!at) return <span className="text-ink-500">—</span>;
  const d = typeof at === "string" ? new Date(at) : at;
  return <time dateTime={d.toISOString()}>{new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d)}</time>;
}
