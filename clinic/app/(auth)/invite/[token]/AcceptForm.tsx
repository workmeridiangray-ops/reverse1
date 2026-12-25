"use client";
import { useActionState } from "react";
import { Alert } from "@/components/ui/Layout";
import { TextField } from "@/components/ui/Field";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { acceptInvitation, type AcceptState } from "./actions";

export function AcceptForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState<AcceptState, FormData>(acceptInvitation, {});
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      {state.error ? <Alert tone="danger" title="Couldn't create your account">{state.error}</Alert> : null}
      <input type="hidden" name="token" value={token} />
      <input type="email" name="username" value={email} readOnly hidden autoComplete="username" />
      <TextField label="New password" name="password" type="password" autoComplete="new-password" hint="At least 12 characters. A few random words works well." />
      <TextField label="Confirm password" name="confirm" type="password" autoComplete="new-password" />
      <SubmitButton pendingLabel="Creating account…" className="w-full">Create my account</SubmitButton>
    </form>
  );
}
