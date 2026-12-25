import Link from "next/link"; import { Badge } from "@/components/ui/Badge"; import { Button, buttonClass } from "@/components/ui/Button"; import { Alert, EmptyState, PageHeader } from "@/components/ui/Layout";
import { requireUser } from "@/lib/auth/session"; import { switchWorkspace } from "@/lib/auth/actions"; import { run } from "@/lib/db";
export const metadata = { title: "Choose a workspace" }; export const dynamic = "force-dynamic";
export default async function Workspaces({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const a = await requireUser(); const { reason } = await searchParams;
  const rows = await run({ userId: a.user.id }, (tx) => tx.q<{ id: string; name: string; status: string; role: string; mstatus: string }>(`select t.id, t.name, t.status, r.name as role, m.status as mstatus from memberships m join tenants t on t.id=m.tenant_id join roles r on r.id=m.role_id and r.tenant_id=m.tenant_id where m.user_id=$1 order by t.name`, [a.user.id]));
  return (<><PageHeader title="Choose a workspace" description={`Signed in as ${a.user.email}. Each institution is a separate workspace; you only see data from the one you open.`} />
    {reason ? <div className="mb-4"><Alert tone="warn">{reason === "closed" ? "That workspace has been closed." : "You no longer have access to that workspace."}</Alert></div> : null}
    {rows.length === 0 ? <EmptyState title="You aren’t a member of any workspace" action={<Link href="/signup" className={buttonClass("primary")}>Create one</Link>}>Ask an institution to invite you, or create a workspace.</EmptyState> : <ul className="space-y-3">{rows.map((w) => (<li key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-4 shadow-card"><div><p className="font-semibold">{w.name}</p><p className="text-sm text-ink-500">{w.role}</p></div>
      {w.mstatus !== "active" ? <Badge status={w.mstatus} /> : w.status === "closed" ? <Badge status="closed" /> : <form action={switchWorkspace}><input type="hidden" name="tenant_id" value={w.id} /><Button type="submit" variant="primary" size="sm">Open</Button></form>}</li>))}</ul>}</>);
}
