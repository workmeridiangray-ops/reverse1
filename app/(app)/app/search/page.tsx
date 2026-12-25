import Link from "next/link"; import { Card, EmptyState, PageHeader } from "@/components/ui/Layout"; import { can, dbCtx, requireTenant } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { studentScope } from "@/lib/scope";
export const metadata = { title: "Search" }; export const dynamic = "force-dynamic";
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const a = await requireTenant(); const q = (await searchParams).q?.trim() ?? ""; const like = `%${q}%`;
  const r = q.length < 2 ? null : await run(dbCtx(a), async (tx) => { const p: unknown[] = [like]; const scope = can(a, "students.read") ? studentScope(a, p) : "false";
    return { students: can(a, "students.read") ? await tx.q<{ id: string; student_no: string; full_name: string }>(`select s.id, s.student_no, s.full_name from students s where (s.full_name ilike $1 or s.student_no ilike $1 or s.email ilike $1) and ${scope} order by s.full_name limit 10`, p) : [],
      courses: can(a, "academics.read") ? await tx.q<{ id: string; code: string; title: string }>("select id, code, title from courses where code ilike $1 or title ilike $1 order by code limit 10", [like]) : [], apps: can(a, "admissions.read") ? await tx.q<{ id: string; applicant_name: string; status: string }>("select id, applicant_name, status from applications where applicant_name ilike $1 or applicant_email ilike $1 order by created_at desc limit 10", [like]) : [] }; });
  const total = r ? r.students.length + r.courses.length + r.apps.length : 0;
  return (<><PageHeader title="Search" description={q ? `Results for “${q}” (only what your role may see)` : "Type at least two characters."} />{r && total === 0 ? <EmptyState title="Nothing found">Try a student number, name, course code or applicant.</EmptyState> : null}<div className="space-y-4">
    {r?.students.length ? <Card title="Students"><ul className="space-y-1">{r.students.map((s) => <li key={s.id}><Link href={`/app/students/${s.id}`}>{s.full_name}</Link> <span className="text-ink-500">{s.student_no}</span></li>)}</ul></Card> : null}
    {r?.courses.length ? <Card title="Courses"><ul className="space-y-1">{r.courses.map((s) => <li key={s.id}><Link href={`/app/r/courses/${s.id}`}>{s.code} — {s.title}</Link></li>)}</ul></Card> : null}
    {r?.apps.length ? <Card title="Applications"><ul className="space-y-1">{r.apps.map((s) => <li key={s.id}><Link href={`/app/admissions/${s.id}`}>{s.applicant_name}</Link> <span className="text-ink-500">{s.status}</span></li>)}</ul></Card> : null}</div></>);
}
