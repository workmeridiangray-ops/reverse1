import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Flash } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { acceptInvite, signOut } from "../actions";
export const metadata: Metadata = { title: "Invitation", robots: { index: false } };
export default async function Invite({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const q = await searchParams; const sb = await createClient(); const token = (q.token ?? "").replace(/[^0-9a-f]/g, "");
  const inv = ((await sb.rpc("invitation_info", { p_token: token })).data as any[] | null)?.[0];
  const { data: { user } } = await sb.auth.getUser();
  const why: Record<string, string> = { accepted: "This invitation was already used. Sign in to open the workspace.", revoked: "This invitation was withdrawn. Ask for a new one.", expired: "This invitation has expired. Ask for a new one." };
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-16"><h1 className="text-2xl font-semibold">{inv ? `Join ${inv.company}` : "Invitation not found"}</h1><div className="mt-6"><Flash error={q.error} /></div>
      <div className="card space-y-4 p-6">
        {!inv ? <p>Check that you opened the whole link, or ask for a new invitation.</p> : inv.state !== "open" ? <><p>{why[inv.state]}</p><Link className="btn" href="/login">Sign in</Link></> : (
          <><p>You were invited as <strong>{inv.role}</strong>, using <strong>{inv.email}</strong>.</p>
            {user ? user.email?.toLowerCase() === inv.email ? <form action={acceptInvite}><input type="hidden" name="token" value={token} /><SubmitButton>Accept and open workspace</SubmitButton></form>
              : <><p className="text-warn">You are signed in as {user.email}.</p><form action={signOut}><button className="btn">Sign out, then open the link again</button></form></>
              : <div className="flex flex-wrap gap-2"><Link className="btn btn-primary" href={`/signup?invite=${token}`}>Create a login</Link><Link className="btn" href={`/login?next=${encodeURIComponent(`/invite?token=${token}`)}`}>I already have one</Link></div>}</>)}
      </div></main>
  );
}
