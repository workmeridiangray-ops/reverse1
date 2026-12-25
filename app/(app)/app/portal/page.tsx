import Link from "next/link"; import { Money } from "@/components/ui/Format"; import { Card, PageHeader, Stat } from "@/components/ui/Layout"; import { dbCtx } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { duesFor } from "@/lib/fees"; import { portalAuth } from "@/lib/portal";
export const metadata = { title: "My home" }; export const dynamic = "force-dynamic";
export default async function PortalHome() {
  const { a, studentId } = await portalAuth();
  const d = await run(dbCtx(a), async (tx) => ({ s: await tx.one<{ full_name: string; student_no: string }>("select full_name, student_no from students where id=$1", [studentId]), dues: await duesFor(tx, studentId),
    regs: (await tx.one<{ n: number }>("select count(*)::int as n from registrations where student_id=$1 and status in ('enrolled','pending_approval')", [studentId])).n, results: (await tx.one<{ n: number }>("select count(*)::int as n from results where student_id=$1 and state='published'", [studentId])).n,
    notices: await tx.q<{ id: string; title: string; body: string }>("select id, title, body from notices where audience in ('all','students') order by published_at desc limit 5") }));
  return (<><PageHeader title={`Hello, ${d.s.full_name.split(" ")[0]}`} description={`Student ${d.s.student_no}`} /><div className="grid gap-3 sm:grid-cols-3"><Stat label="Current courses" value={d.regs} href="/app/portal/register" /><Stat label="Published results" value={d.results} href="/app/portal/results" /><Stat label="Dues" value={<Money minor={d.dues} />} href="/app/portal/dues" /></div>
    <Card title="Notices" className="mt-5">{d.notices.length === 0 ? <p className="text-ink-500">No notices.</p> : <ul className="space-y-2">{d.notices.map((n) => <li key={n.id}><b>{n.title}</b> — {n.body}</li>)}</ul>}</Card><p className="mt-4 text-sm text-ink-500"><Link href="/app/notifications">Notifications</Link></p></>);
}
