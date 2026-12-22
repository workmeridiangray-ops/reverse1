"use client";
import { useActionState } from "react";
import { createInvitation, type InviteState } from "@/app/(app)/admin/invitations/actions";
import { SelectField, TextField } from "@/components/ui/Field";
import { Alert } from "@/components/ui/Layout";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { ROLE_LABEL, ROLES } from "@/lib/rules/routing";

export function InviteForm({ patients, presetPatient }: { patients: Array<{ id: string; name: string }>; presetPatient?: string }) {
  const [state, action] = useActionState<InviteState, FormData>(createInvitation, {});
  return (
    <div className="flex flex-col gap-5">
      {state.error ? <Alert tone="danger" title="Not sent">{state.error}</Alert> : null}
      {state.link ? (
        <Alert tone="ok" title={`Invitation ready for ${state.email}`}>
          <p>Send them this link. It works once, expires in 7 days, and <strong>this is the only time it is shown</strong>.</p>
          <p className="mt-2 break-all rounded bg-canvas p-2 font-mono text-sm" data-testid="invite-link">{state.link}</p>
        </Alert>
      ) : null}
      <form action={action} className="grid gap-4 md:grid-cols-2" noValidate>
        <TextField label="Email" name="email" type="email" autoComplete="off" />
        <TextField label="Full name" name="full_name" autoComplete="off" maxLength={200} />
        <SelectField label="Role" name="role" defaultValue={presetPatient ? "patient" : "receptionist"}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </SelectField>
        <SelectField label="Patient record" name="patient_id" optional defaultValue={presetPatient ?? ""} hint="Only for patient accounts.">
          <option value="">Not a patient account</option>
          {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </SelectField>
        <div className="md:col-span-2"><SubmitButton pendingLabel="Creating…">Create invitation</SubmitButton></div>
      </form>
    </div>
  );
}
