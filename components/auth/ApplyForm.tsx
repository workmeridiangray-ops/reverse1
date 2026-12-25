"use client";
import { ActionForm } from "@/components/ui/Form"; import { Grid, SelectField, TextAreaField, TextField } from "@/components/ui/Field"; import { SubmitButton } from "@/components/ui/SubmitButton"; import type { FormState } from "@/lib/form-state";
type A = (p: FormState, f: FormData) => Promise<FormState>;
export function ApplyForm({ action, slug, options }: { action: A; slug: string; options: Array<{ value: string; label: string }> }) {
  return (<ActionForm action={action} resetOnSuccess className="space-y-4"><input type="hidden" name="slug" value={slug} /><SelectField label="Programme and category" name="choice"><option value="">Choose…</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</SelectField>
    <Grid><TextField label="Full name" name="name" autoComplete="name" /><TextField label="Email" name="email" type="email" autoComplete="email" /><TextField label="Mobile number" name="phone" optional autoComplete="tel" /><TextField label="Date of birth" name="dob" type="date" optional /></Grid><div className="hidden" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div><SubmitButton>Submit application</SubmitButton></ActionForm>);
}
export function EnquiryForm({ action, slug }: { action: A; slug: string }) {
  return (<ActionForm action={action} resetOnSuccess className="space-y-4"><input type="hidden" name="slug" value={slug} /><Grid><TextField label="Your name" name="name" autoComplete="name" /><TextField label="Email" name="email" type="email" /><TextField label="Phone" name="phone" optional /></Grid><TextAreaField label="Your question" name="message" /><div className="hidden" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div><SubmitButton>Send enquiry</SubmitButton></ActionForm>);
}
