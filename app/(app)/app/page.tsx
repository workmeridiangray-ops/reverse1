import Link from "next/link"; import { redirect } from "next/navigation";
import { Card, PageHeader, Stat } from "@/components/ui/Layout"; import { can, dbCtx, isStaffRole, requireTenant } from "@/lib/auth/session"; import { run } from "@/lib/db";
export const metadata = { title: "Home" }; export const dynamic = "force-dynamic";
export default async function Home() {
  const a = await requireTenant(); if (!isStaffRole(a)) redirect("/app/portal");
  const c = await run(dbCtx(a), async (tx) => tx.one<Record<string, number>>(`select (select count(*)::int from students where status='active') students, (select count(*)::int from applications where status in ('submitted','under_review')) apps_open, (select count(*)::int from registrations where status='pending_approval') regs_pending,
    (select count(*)::int from service_requests where status in ('submitted','in_review')) reqs, (select count(*)::int from section_assessments where status in ('submitted','moderated','approved')) marks_wip, (select count(*)::int from refunds where status='requested') refunds, (select count(*)::int from sections s where s.faculty_membership_id=$1) my_sections`, [a.membership.id]));
  const tiles: Array<[string, number, string, boolean]> = [["Active students", c.students!, "/app/students", can(a, "students.read")], ["Applications to review", c.apps_open!, "/app/admissions", can(a, "admissions.read")], ["Registrations awaiting approval", c.regs_pending!, "/app/teaching/approvals", can(a, "registration.advise") || can(a, "registration.manage")], ["Student requests", c.reqs!, "/app/students?tab=requests", can(a, "requests.manage")], ["Results in the pipeline", c.marks_wip!, "/app/exams", can(a, "results.moderate") || can(a, "results.approve") || can(a, "results.publish")], ["Refunds awaiting approval", c.refunds!, "/app/fees?tab=refunds", can(a, "fees.refund.approve")], ["My sections", c.my_sections!, "/app/teaching", can(a, "attendance.mark")]];
  const shown = tiles.filter((t) => t[3]);
  return (<><PageHeader title={`Welcome, ${a.user.fullName.split(" ")[0]}`} description={`${a.workspace.name} · ${a.membership.roleName}`} />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{shown.map(([l, n, h]) => <Stat key={l} label={l} value={n} href={h} />)}</div>
    {a.workspace.setup.institution || !can(a, "workspace.manage") ? null : <Card className="mt-6" title="Finish setting up"><p className="text-ink-700">Complete your institution details and academic structure. <Link href="/app/setup">Open the setup checklist</Link>.</p></Card>}</>);
}
