import Link from "next/link"; import { Card, PageHeader } from "@/components/ui/Layout"; import { requireTenant } from "@/lib/auth/session"; import { GROUPS, RESOURCES } from "@/lib/resources";
export const metadata = { title: "Academics" };
export default async function Academics() {
  const a = await requireTenant("academics.read", "admissions.read", "fees.read", "campus.manage"); const p = a.membership.permissions;
  return (<><PageHeader title="Academic structure & registers" description="Institution, curriculum, rooms, admissions setup, fee heads and campus registers." /><div className="grid gap-5 md:grid-cols-2">{GROUPS.map((g) => { const rs = RESOURCES.filter((r) => r.group === g && r.read.some((x) => p.includes(x))); if (!rs.length) return null;
    return (<Card key={g} title={g}><ul className="space-y-1">{rs.map((r) => <li key={r.key}><Link href={`/app/r/${r.key}`} className="inline-flex min-h-touch items-center no-underline hover:underline">{r.plural}</Link></li>)}{g === "Curriculum" && p.includes("academics.read") ? <li><Link href="/app/academics/curriculum" className="inline-flex min-h-touch items-center no-underline hover:underline">Prerequisites &amp; curriculum map</Link></li> : null}</ul></Card>); })}</div></>);
}
