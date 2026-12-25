"use client";
import { useRef, type ReactNode } from "react";
import { Button } from "./Button";
export function ConfirmSubmit({ children, title, body, confirmLabel = "Confirm" }: { children: ReactNode; title: string; body: ReactNode; confirmLabel?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (<><Button type="button" variant="secondary" size="sm" onClick={() => ref.current?.showModal()}>{children}</Button>
    <dialog ref={ref} aria-labelledby="confirm-title" className="w-[min(28rem,92vw)] rounded-lg border border-line bg-surface p-0 shadow-raised backdrop:bg-ink-900/40"><div className="space-y-3 p-5"><h2 id="confirm-title" className="text-lg font-semibold">{title}</h2><div className="text-ink-700">{body}</div>
      <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="secondary" size="sm" onClick={() => ref.current?.close()}>Cancel</Button><Button type="submit" variant="danger" size="sm" onClick={() => ref.current?.close()}>{confirmLabel}</Button></div></div></dialog></>);
}
