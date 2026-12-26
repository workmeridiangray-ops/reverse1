"use client";
import { setTheme } from "@/lib/theme-actions";
export function ThemeSwitch({ current }: { current: string }) {
  return (<form action={setTheme}><label className="sr-only" htmlFor="theme-select">Colour theme</label>
    <select id="theme-select" name="theme" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()} className="min-h-touch rounded border border-line-strong bg-surface px-2 text-sm"><option value="system">Theme: system</option><option value="light">Theme: light</option><option value="dark">Theme: dark</option></select></form>);
}
