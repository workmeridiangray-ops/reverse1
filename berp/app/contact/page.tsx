import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SiteFooter, SiteHeader } from "@/components/site";
import { Field, Flash, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
export const metadata: Metadata = { title: "Contact and demo" };
async function send(f: FormData) {
  "use server";
  if (f.get("website")) redirect("/contact?ok=1"); // hidden field that only bots fill in
  const s = (k: string) => String(f.get(k) ?? "");
  const { error } = await (await createClient()).rpc("submit_lead", { p_kind: s("kind") === "demo" ? "demo" : "contact", p_name: s("name"), p_email: s("email"), p_company: s("company"), p_message: s("message") });
  redirect(error ? `/contact?error=${encodeURIComponent(error.message)}` : "/contact?ok=1");
}
export default async function Contact({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const q = await searchParams;
  return <><SiteHeader /><main id="main" className="mx-auto max-w-xl px-4 py-14"><h1 className="text-3xl font-semibold tracking-tight">Contact us or book a demo</h1><div className="mt-6"><Flash ok={q.ok && "Thank you. We have your message and will reply by email."} error={q.error} /></div>
    <form action={send} className="card space-y-4 p-6"><Field label="I would like" name="kind"><select id="kind" name="kind" className="input"><option value="demo">A demo</option><option value="contact">An answer to a question</option></select></Field><Field label="Your name" name="name"><TextInput name="name" required minLength={2} maxLength={100} autoComplete="name" /></Field><Field label="Work email" name="email"><TextInput name="email" type="email" required autoComplete="email" /></Field><Field label="Company" name="company"><TextInput name="company" maxLength={150} autoComplete="organization" /></Field><Field label="Message" name="message"><textarea id="message" name="message" rows={4} maxLength={2000} className="input py-2" /></Field><div className="hidden" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div><SubmitButton>Send</SubmitButton></form></main><SiteFooter /></>;
}
