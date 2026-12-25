"use client";
import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import type { FormState } from "@/lib/server/action";

type Props = { action: (p: FormState, fd: FormData) => Promise<FormState>; children: ReactNode; submit: string; danger?: boolean; confirm?: string; className?: string; resetOnOk?: boolean; secondary?: boolean; small?: boolean; draft?: string };
/** Pending state, double-submit guard, inline error/success, and an unsaved-changes warning. */
export function ActionForm({ action, children, submit, danger, confirm: confirmText, className, resetOnOk, secondary, small, draft }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [dirty, setDirty] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const [restored, setRestored] = useState(false);
  // Draft saving (opt-in per form): field values are kept in this browser until the form is saved or the draft is discarded. Never stores passwords or files.
  const draftKey = draft ? `draft:${draft}` : null;
  const fields = () => Array.from(ref.current?.elements ?? []).filter((e): e is HTMLInputElement => "name" in e && !!(e as HTMLInputElement).name && !["password", "file", "hidden", "submit", "button", "checkbox", "radio"].includes((e as HTMLInputElement).type));
  useEffect(() => {
    if (!draftKey) return;
    try { const raw = localStorage.getItem(draftKey); if (!raw) return; const v = JSON.parse(raw) as Record<string, string>; let any = false;
      for (const f of fields()) if (v[f.name] != null && v[f.name] !== "" && !f.value) { f.value = v[f.name]!; any = true; }
      if (any) { setRestored(true); setDirty(true); } } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  const saveDraft = () => { if (!draftKey) return; try { const v: Record<string, string> = {}; for (const f of fields()) v[f.name] = f.value; localStorage.setItem(draftKey, JSON.stringify(v)); } catch {} };
  const clearDraft = () => { if (draftKey) try { localStorage.removeItem(draftKey); } catch {} };
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  useEffect(() => { if (state?.ok) { setDirty(false); clearDraft(); setRestored(false); if (resetOnOk || draftKey) ref.current?.reset(); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, resetOnOk]);
  return (
    // Submit through a transition instead of the form `action` prop: React would otherwise reset every field after a failed
    // submission and wipe the user's input. Fields are only reset after success (resetOnOk).
    <form ref={ref} onChange={() => { setDirty(true); saveDraft(); }} className={className}
      onSubmit={(e) => { e.preventDefault(); if (pending) return; if (confirmText && !window.confirm(confirmText)) return; const fd = new FormData(e.currentTarget); startTransition(() => run(fd)); }}>
      {restored && <p role="status" className="mb-2 rounded bg-[#FBF0D9] px-3 py-2 text-sm text-warn">Unsaved draft restored from this browser. <button type="button" className="underline" onClick={() => { clearDraft(); ref.current?.reset(); setRestored(false); setDirty(false); }}>Discard draft</button></p>}
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`${danger ? "btn-danger" : secondary ? "btn-secondary" : "btn-primary"} ${small ? "btn-sm" : ""}`} aria-busy={pending}>
          {pending ? "Saving…" : submit}
        </button>
        <div aria-live="polite" role="status" className="text-sm">
          {state?.error && <span className="text-danger" role="alert">⚠ {state.error}</span>}
          {state?.ok && !pending && <span className="text-ok">✓ {state.ok}</span>}
        </div>
      </div>
    </form>
  );
}
