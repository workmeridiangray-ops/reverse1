"use client";
import { useEffect, useState } from "react";
/** Persistent confirmation region: shows an action's result even when the form that triggered it disappears (e.g. an offer was issued, so the "Issue offer" card is gone). */
export function FlashHost() {
  const [items, setItems] = useState<Array<{ id: number; text: string }>>([]);
  useEffect(() => { const h = (e: Event) => { const text = (e as CustomEvent<string>).detail; const id = Date.now() + Math.random(); setItems((x) => [...x.slice(-2), { id, text }]); setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 9000); }; window.addEventListener("cr-flash", h); return () => window.removeEventListener("cr-flash", h); }, []);
  return (<div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">{items.map((i) => (<div key={i.id} data-testid="flash" className="pointer-events-auto max-w-md rounded-lg border border-ok-line bg-ok-bg px-4 py-3 text-sm font-semibold text-ok-fg shadow-raised">✓ {i.text}</div>))}</div>);
}
export const flash = (text: string) => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("cr-flash", { detail: text })); };
