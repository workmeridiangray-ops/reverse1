import type { Metadata } from "next";
import Link from "next/link";
import { Field, Flash, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { forgotPassword } from "../actions";
export const metadata: Metadata = { title: "Reset your password" };
export default async function Forgot({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const q = await searchParams;
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-16"><h1 className="text-2xl font-semibold">Reset your password</h1><div className="mt-6"><Flash ok={q.ok} error={q.error} /></div>
      <form action={forgotPassword} className="card space-y-4 p-6"><Field label="Work email" name="email"><TextInput name="email" type="email" required autoComplete="email" /></Field><SubmitButton>Email me a reset link</SubmitButton></form>
      <p className="mt-4 text-sm"><Link className="text-brand underline" href="/login">Back to sign in</Link></p></main>
  );
}
