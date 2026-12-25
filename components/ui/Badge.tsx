import { statusVisual, type Tone } from "@/lib/ui/status";
const TONE: Record<Tone, string> = { ok: "bg-ok-bg text-ok-fg border-ok-line", warn: "bg-warn-bg text-warn-fg border-warn-line", danger: "bg-danger-bg text-danger-fg border-danger-line", info: "bg-info-bg text-info-fg border-info-line", neutral: "bg-neutral-bg text-neutral-fg border-neutral-line", critical: "bg-critical-bg text-critical-fg border-critical-line", brand: "bg-brand-50 text-brand-700 border-brand-200" };
/** Colour + symbol + word, never colour alone. */
export function Badge({ status, label, size = "md" }: { status: string; label?: string; size?: "sm" | "md" }) {
  const v = statusVisual(status, label);
  return (<span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill border font-semibold ${TONE[v.tone]} ${size === "sm" ? "px-2 py-0.5 text-caption" : "px-2.5 py-1 text-sm"}`}><span aria-hidden="true">{v.icon}</span><span>{v.label}</span></span>);
}
