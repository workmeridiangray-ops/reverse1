import Link from "next/link"; import { InviteForm } from "@/components/auth/Forms"; import { buttonClass } from "@/components/ui/Button"; import { Alert, PageHeader } from "@/components/ui/Layout";
import { getAuth } from "@/lib/auth/session"; import { sha256 } from "@/lib/crypto"; import { asSystem, enterTenant } from "@/lib/db";
export const metadata = { title: "Accept invitation" }; export const dynamic = "force-dynamic";
export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await asSystem(async (tx) => {
    const i = await tx.maybe<{ tenant_id: string; email: string; status: string; expires_at: Date; role_id: string }>("select tenant_id, email, status, expires_at, role_id from invitations where token_hash=$1", [sha256(token)]);
    if (!i) return null;
    const t = await tx.one<{ name: string }>("select name from tenants where id=$1", [i.tenant_id]);
    const u = await tx.maybe("select 1 from users where email=$1", [i.email]);
    await enterTenant(tx, i.tenant_id);
    const r = await tx.one<{ name: string }>("select name from roles where id=$1", [i.role_id]);
    return { email: i.email, status: i.status, expires_at: i.expires_at, workspace: t.name, role: r.name, user_exists: !!u };
  });
  const me = await getAuth();
  if (!inv || inv.status !== "pending" || inv.expires_at.getTime() < Date.now()) return (<div className="mx-auto max-w-xl px-4 py-10"><PageHeader title="This invitation is no longer valid" /><Alert tone="warn" title={inv?.status === "revoked" ? "It was withdrawn by the institution." : inv?.status === "accepted" ? "It has already been used." : "It has expired."}>Ask the institution to send you a new invitation.</Alert></div>);
  return (<div className="mx-auto max-w-md px-4 py-10"><PageHeader title={`Join ${inv.workspace}`} description={<>You were invited as <b>{inv.role}</b> using <b>{inv.email}</b>.</>} />
    {inv.user_exists && me?.user.email !== inv.email ? <Alert tone="info" title="You already have an account with this email.">Sign in first, then come back to this link.<p className="mt-3"><Link className={buttonClass("primary")} href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>Sign in</Link></p></Alert> : <div className="rounded-lg border border-line bg-surface p-5 shadow-card"><InviteForm token={token} existing={inv.user_exists} /></div>}</div>);
}
