import type { Metadata } from "next";
import { Field, Flash, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { setNewPassword } from "../actions";
export const metadata: Metadata = { title: "Choose a new password" };
export default async function Reset({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const q = await searchParams;
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-16"><h1 className="text-2xl font-semibold">Choose a new password</h1><div className="mt-6"><Flash error={q.error} /></div>
      <form action={setNewPassword} className="card space-y-4 p-6"><Field label="New password" name="password" hint="At least 10 characters."><TextInput name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>
        <Field label="Repeat it" name="again"><TextInput name="again" type="password" required minLength={10} autoComplete="new-password" /></Field><SubmitButton>Save password</SubmitButton></form></main>
  );
}
