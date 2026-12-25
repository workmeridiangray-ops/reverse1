"use client";
import { ActionForm } from "@/components/ui/Form";
import { Grid, TextAreaField, TextField } from "@/components/ui/Field";
import { SubmitButton } from "@/components/ui/SubmitButton";
import type { FormState } from "@/lib/form-state";
export function LeadForm({ action, kind }: { action: (p: FormState, f: FormData) => Promise<FormState>; kind: "demo" | "contact" }) {
  return (<ActionForm action={action} resetOnSuccess className="space-y-4"><Grid><TextField label="Your name" name="name" autoComplete="name" /><TextField label="Work email" name="email" type="email" autoComplete="email" /><TextField label="Phone" name="phone" type="tel" optional /><TextField label="Institution" name="organisation" optional={kind === "contact"} /></Grid>
    <div className="hidden" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div><TextAreaField label={kind === "demo" ? "What would you like to see?" : "How can we help?"} name="message" optional={kind === "demo"} /><SubmitButton pendingLabel="Sending…">{kind === "demo" ? "Request demo" : "Send message"}</SubmitButton></ActionForm>);
}
