import { notFound } from "next/navigation"; import { ApplyForm, EnquiryForm } from "@/components/auth/ApplyForm"; import { Alert, PageHeader } from "@/components/ui/Layout"; import { asSystem, enterTenant } from "@/lib/db"; import { submitApplication, submitEnquiry } from "@/lib/apply";
export const dynamic = "force-dynamic"; export const metadata = { title: "Apply" };
export default async function Apply({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; if (!/^[a-z0-9-]{2,60}$/.test(slug)) notFound();
  const d = await asSystem(async (tx) => { const t = await tx.maybe<{ id: string; name: string }>("select id, name from tenants where slug=$1 and status in ('trial','active','past_due')", [slug]); if (!t) return null; await enterTenant(tx, t.id);
    return { t, opts: await tx.q<{ cycle_id: string; programme_id: string; category: string; cycle: string; programme: string; closes_on: string }>("select m.cycle_id, m.programme_id, m.category, c.name as cycle, p.name as programme, c.closes_on::text from seat_matrix m join admission_cycles c on c.id=m.cycle_id join programmes p on p.id=m.programme_id where c.status='open' and current_date between c.opens_on and c.closes_on order by p.name, m.category") }; });
  if (!d) notFound();
  return (<div className="mx-auto max-w-2xl px-4 py-10"><PageHeader title={`Apply to ${d.t.name}`} description="Submit your details; the admissions office will contact you about documents and next steps." />
    {d.opts.length === 0 ? <Alert tone="info" title="Applications are not open right now">Please check back later, or send an enquiry below.</Alert> : <div className="rounded-lg border border-line bg-surface p-5"><ApplyForm action={submitApplication} slug={slug} options={d.opts.map((o) => ({ value: `${o.cycle_id}:${o.programme_id}:${encodeURIComponent(o.category)}`, label: `${o.programme} — ${o.category} (${o.cycle}, apply by ${o.closes_on})` }))} /></div>}
    <h2 className="mb-3 mt-10 text-h2 font-semibold">Have a question first?</h2><div className="rounded-lg border border-line bg-surface p-5"><EnquiryForm action={submitEnquiry} slug={slug} /></div></div>);
}
