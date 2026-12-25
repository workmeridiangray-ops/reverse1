import Link from "next/link"; import { InviteForm } from "@/components/auth/Forms"; import { buttonClass } from "@/components/ui/Button"; import { Alert, PageHeader } from "@/components/ui/Layout";
import { getAuth } from "@/lib/auth/session"; import { sha256 } from "@/lib/crypto"; import { asSystem } from "@/lib/db";
export const metadata = { title: "Accept invitation" }; export const dynamic = "force-dynamic";
export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await asSystem((tx) => tx.maybe<{ email: string; status: string; expires_at: Date; workspace: string; role: string; user_exists: boolean }>(`select i.email, i.status, i.expires_at, t.name as workspace, r.name as role, exists(select 1 from users u where u.email=i.email) as user_exists from invitations i join tenants t on t.id=i.tenant_id join roles r on r.id=i.role_id and r.tenant_id=i.tenant_id where i.token_hash=$1`, [sha256(token)]));
  const me = await getAuth();
  if (!inv || inv.status !== "pending" || inv.expires_at.getTime() < Date.now()) return (<div className="mx-auto max-w-xl px-4 py-10"><PageHeader title="This invitation is no longer valid" /><Alert tone="warn" title={inv?.status === "revoked" ? "It was withdrawn by the institution." : inv?.status === "accepted" ? "It has already been used." : "It has expired."}>Ask the institution to send you a new invitation.</Alert></div>);
  return (<div className="mx-auto max-w-md px-4 py-10"><PageHeader title={`Join ${inv.workspace}`} description={<>You were invited as <b>{inv.role}</b> using <b>{inv.email}</b>.</>} />
    {inv.user_exists && me?.user.email !== inv.email ? <Alert tone="info" title="You already have an account with this email.">Sign in first, then come back to this link.<p className="mt-3"><Link className={buttonClass("primary")} href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>Sign in</Link></p></Alert> : <div className="rounded-lg border border-line bg-surface p-5 shadow-card"><InviteForm token={token} existing={inv.user_exists} /></div>}</div>);
}
