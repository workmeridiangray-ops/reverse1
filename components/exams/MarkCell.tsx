"use client";
import { useFormCtx } from "@/components/ui/Form";
export function MarkCell({ name, defaultValue, label, disabled }: { name: string; defaultValue: string; label: string; disabled?: boolean }) {
  const err = useFormCtx().fields[name];
  return <input name={name} defaultValue={defaultValue} aria-label={label} aria-invalid={err ? true : undefined} title={err ? `Allowed: ${err}` : undefined} disabled={disabled} inputMode="decimal" autoComplete="off" className="min-h-touch w-20 rounded border border-line-strong px-2 text-right tabular-nums aria-[invalid=true]:border-2 aria-[invalid=true]:border-danger-fg disabled:bg-sunken" />;
}
