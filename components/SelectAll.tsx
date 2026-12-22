"use client";
/** Ticks or clears every enabled checkbox called `name` in the same form. */
export function SelectAll({ name, label }: { name: string; label: string }) {
  return <label className="mb-2 flex min-h-[40px] items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" onChange={(e) => e.currentTarget.form?.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]:not(:disabled)`).forEach((i) => { i.checked = e.currentTarget.checked; })} />{label}</label>;
}
