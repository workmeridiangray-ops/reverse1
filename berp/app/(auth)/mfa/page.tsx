import type { Metadata } from "next";
import { Field, Flash, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { signOut, verifyMfa } from "../actions";
export const metadata: Metadata = { title: "Two-step sign-in" };
export default async function Mfa({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const q = await searchParams;
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-16"><h1 className="text-2xl font-semibold">Two-step sign-in</h1><p className="mt-1 text-muted">Enter the 6-digit code from your authenticator app.</p><div className="mt-6"><Flash error={q.error} /></div>
      <form action={verifyMfa} className="card space-y-4 p-6"><Field label="Code" name="code"><TextInput name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" autoFocus /></Field><SubmitButton>Continue</SubmitButton></form>
      <form action={signOut} className="mt-4"><button className="text-sm text-brand underline">Sign in as someone else</button></form></main>
  );
}
