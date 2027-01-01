import Link from "next/link"; import { Money } from "@/components/ui/Format"; import { Card, PageHeader, Stat } from "@/components/ui/Layout"; import { dbCtx } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { duesFor } from "@/lib/fees"; import { portalAuth } from "@/lib/portal"; import { studentNotices } from "@/lib/notices"; import { NoticeList } from "@/components/notices/Lists";
export const metadata = { title: "My home" }; export const dynamic = "force-dynamic";
export default async function PortalHome() {
  const { a, studentId } = await portalAuth();
  const d = await run(dbCtx(a), async (tx) => ({ s: await tx.one<{ full_name: string; student_no: string }>("select full_name, student_no from students where id=$1", [studentId]), dues: await duesFor(tx, studentId),
    regs: (await tx.one<{ n: number }>("select count(*)::int as n from registrations where student_id=$1 and status in ('enrolled','pending_approval')", [studentId])).n, results: (await tx.one<{ n: number }>("select count(*)::int as n from results where student_id=$1 and state='published'", [studentId])).n,
    notices: await studentNotices(tx, a.user.id, studentId, 5) }));
  return (<><PageHeader title={`Hello, ${d.s.full_name.split(" ")[0]}`} description={`Student ${d.s.student_no}`} /><div className="grid gap-3 sm:grid-cols-3"><Stat label="Current courses" value={d.regs} href="/app/portal/register" /><Stat label="Published results" value={d.results} href="/app/portal/results" /><Stat label="Dues" value={<Money minor={d.dues} />} href="/app/portal/dues" /></div>
    <Card title="Notices" className="mt-5"><NoticeList items={d.notices} /><p className="mt-3"><Link href="/app/portal/notices">All notices and the academic calendar</Link></p></Card><p className="mt-4 text-sm text-ink-500"><Link href="/app/notifications">Notifications</Link></p></>);
}
