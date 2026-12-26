"use client";
import { createContext, startTransition, useActionState, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { initialState, type FormState } from "@/lib/form-state";
import { Alert } from "./Layout";
import { flash } from "./Flash";
const Ctx = createContext<{ fields: Record<string, string>; pending: boolean }>({ fields: {}, pending: false });
export const useFormCtx = () => useContext(Ctx);
type Action = (prev: FormState, fd: FormData) => Promise<FormState>;
/** Server-action form: field errors, per-render idempotency key, leave-page warning when dirty, optional local draft (`draftKey`). */
export function ActionForm({ action, children, className = "", resetOnSuccess = false, draftKey, id }: { action: Action; children: ReactNode; className?: string; resetOnSuccess?: boolean; draftKey?: string; id?: string }) {
  const [state, formAction, pending] = useActionState(async (p: FormState, f: FormData) => { const r = await action(p, f); if (r.ok && r.message) flash(r.message); return r; }, initialState); // announce here: the form itself may unmount after the page refreshes
  const ref = useRef<HTMLFormElement>(null); const [dirty, setDirty] = useState(false); const [restored, setRestored] = useState(false); const last = useRef<number | undefined>(undefined);
  const [key, setKey] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random())));
  const store = useCallback(() => { try { return window.localStorage; } catch { return null; } }, []);
  useEffect(() => { if (!draftKey || !ref.current) return; const raw = store()?.getItem(`draft:${draftKey}`); if (!raw) return;
    try { for (const [n, v] of Object.entries(JSON.parse(raw) as Record<string, string>)) { const el = ref.current.elements.namedItem(n); if (el instanceof HTMLInputElement && el.type !== "checkbox" && el.type !== "file") el.value = v; else if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) el.value = v; } setRestored(true); setDirty(true); } catch { /* ignore */ } }, [draftKey, store]);
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty]);
  useEffect(() => { if (!state.nonce || state.nonce === last.current) return; last.current = state.nonce;
    if (state.ok) { setDirty(false); setRestored(false); if (draftKey) store()?.removeItem(`draft:${draftKey}`); setKey(crypto.randomUUID()); if (resetOnSuccess) ref.current?.reset(); }
    else if (state.error) ref.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(); }, [state, draftKey, resetOnSuccess, store]);
  const onChange = () => { setDirty(true); if (draftKey && ref.current) { const d: Record<string, string> = {}; for (const [k, v] of new FormData(ref.current).entries()) if (typeof v === "string" && !k.startsWith("$") && k !== "_idem" && !/password|code|secret/i.test(k)) d[k] = v; store()?.setItem(`draft:${draftKey}`, JSON.stringify(d)); } };
  // Submit through a transition instead of <form action>: React 19 would otherwise RESET the form after the action, wiping what the user typed when validation fails.
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (pending) return; const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null); startTransition(() => formAction(fd)); };
  return (<Ctx.Provider value={{ fields: state.fields ?? {}, pending }}><form id={id} ref={ref} onSubmit={submit} onInput={onChange} onChange={onChange} className={className} aria-busy={pending}>
    <input type="hidden" name="_idem" value={key} />
    <div aria-live="polite" className="space-y-3 empty:hidden">{state.error ? <Alert tone="danger" title={state.error} /> : null}{state.ok && state.message ? <Alert tone="ok" title={state.message} /> : null}
      {restored ? <Alert tone="info" title="We restored your unsaved draft from this browser."><button type="button" className="underline" onClick={() => { if (draftKey) store()?.removeItem(`draft:${draftKey}`); ref.current?.reset(); setRestored(false); setDirty(false); }}>Discard draft</button></Alert> : null}</div>
    {children}</form></Ctx.Provider>);
}
