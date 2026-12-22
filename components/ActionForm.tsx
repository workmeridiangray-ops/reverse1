"use client";
import { startTransition, useActionState, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { FormState } from "@/lib/server/action";
import { applyDraft, readDraft, type Draft } from "@/lib/domain/drafts";
import { saveDraftAction } from "@/app/app/drafts";

type Props = { action: (p: FormState, fd: FormData) => Promise<FormState>; children: ReactNode; submit: string; danger?: boolean; confirm?: string; className?: string; resetOnOk?: boolean; secondary?: boolean; small?: boolean; draft?: Draft };
const fields = (f: HTMLFormElement) => Array.from(f.elements) as unknown as HTMLInputElement[];
/** Pending state, double-submit guard, inline error/success, an unsaved-changes warning and, with `draft`, autosave of unfinished entries. */
export function ActionForm({ action, children, submit, danger, confirm: confirmText, className, resetOnOk, secondary, small, draft }: Props) {
  const [state, run, pending] = useActionState(action, null);
  const [dirty, setDirty] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const [offer, setOffer] = useState(!!draft?.data); const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined); const form = draft?.form;
  // Next.js runs server actions one after another, so a save already on its way always lands before the submit that clears the draft.
  const autosave = useCallback(() => { if (!form) return; clearTimeout(timer.current); timer.current = setTimeout(async () => { const f = ref.current; if (!f) return; const ok = await saveDraftAction(form, readDraft(fields(f))).catch(() => false); setNote(ok ? "Draft saved" : "Draft not saved"); if (ok) setDirty(false); }, 1200); }, [form]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  useEffect(() => { if (state?.ok) { clearTimeout(timer.current); setDirty(false); setNote(""); if (resetOnOk) ref.current?.reset(); } else if (state?.error) autosave(); }, [state, resetOnOk, autosave]);
  return (
    // Submit through a transition instead of the form `action` prop: React would otherwise reset every field after a failed
    // submission and wipe the user's input. Fields are only reset after success (resetOnOk).
    // method=post: if someone submits before the page is interactive, field values (passwords included) must not end up in the URL.
    <form ref={ref} method="post" onChange={() => { setDirty(true); if (!offer) { setNote(""); autosave(); } }} className={className}
      onSubmit={(e) => { e.preventDefault(); if (pending) return; if (confirmText && !window.confirm(confirmText)) return; clearTimeout(timer.current); setOffer(false); const fd = new FormData(e.currentTarget); startTransition(() => run(fd)); }}>
      {form && <input type="hidden" name="_draft" value={form} />}
      {offer && draft?.data && <div role="status" className="mb-3 flex flex-wrap items-center gap-2 rounded-md bg-[#E3ECF6] px-3 py-2 text-sm text-info"><span>You have an unfinished draft from {draft.savedAt}.</span>
        <button type="button" className="btn-secondary btn-sm" onClick={() => { const lost = applyDraft(fields(ref.current!), draft.data!); setOffer(false); setNote(lost ? `Draft restored. ${lost} value${lost === 1 ? " is" : "s are"} no longer available, so please choose again.` : "Draft restored"); }}>Restore it</button>
        <button type="button" className="btn-secondary btn-sm" onClick={async () => { setOffer(false); await saveDraftAction(draft.form, null).catch(() => false); if (dirty) autosave(); }}>Discard it</button></div>}
      {children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`${danger ? "btn-danger" : secondary ? "btn-secondary" : "btn-primary"} ${small ? "btn-sm" : ""}`} aria-busy={pending}>
          {pending ? "Saving…" : submit}
        </button>
        <div aria-live="polite" role="status" className="text-sm">
          {state?.error && <span className="text-danger" role="alert">⚠ {state.error}</span>}
          {note && !pending && !state?.error && <span className="text-muted">{note}</span>}
          {state?.ok && !pending && !note && <span className="text-ok">✓ {state.ok}</span>}
        </div>
      </div>
    </form>
  );
}
