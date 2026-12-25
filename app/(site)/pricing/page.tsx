import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
import { Alert, PageHeader } from "@/components/ui/Layout";
import { currentPlans } from "@/lib/catalog";
import { formatMoney } from "@/lib/rules/money";
export const metadata = { title: "Pricing" }; export const dynamic = "force-dynamic";
export default async function Pricing() {
  const plans = await currentPlans();
  return (<div className="mx-auto max-w-page px-4 py-10"><PageHeader title="Pricing" description="Platform subscription in INR, monthly or yearly (two months free). 18% GST is added at checkout." />
    {plans.length === 0 ? <Alert tone="warn" title="Plans are being configured.">Please contact us for current pricing.</Alert> : <div className="grid gap-4 lg:grid-cols-3">{plans.map((p, i) => (
      <section key={p.code} aria-labelledby={`p-${p.code}`} className={`flex flex-col rounded-lg border bg-surface p-5 shadow-card ${i === 1 ? "border-brand-700 ring-1 ring-brand-700" : "border-line"}`}>
        <h2 id={`p-${p.code}`} className="text-title font-semibold">{p.name}</h2><p className="text-ink-500">{p.description}</p>
        <p className="mt-4 text-3xl font-semibold tabular-nums">{formatMoney(p.month).replace(".00", "")}<span className="text-base font-normal text-ink-500"> / month</span></p><p className="text-sm text-ink-500">or {formatMoney(p.year).replace(".00", "")} / year</p>
        <ul className="mt-4 flex-1 space-y-1.5 text-sm"><li>Up to <b>{p.students.toLocaleString("en-IN")}</b> active students</li><li>Up to <b>{p.users}</b> staff users</li><li><b>{p.campuses}</b> campus{p.campuses > 1 ? "es" : ""}</li><li><b>{Math.round(p.storage_mb / 1024)} GB</b> storage</li>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
        <Link href="/signup" className={`mt-5 ${buttonClass(i === 1 ? "primary" : "secondary")}`}>Start free trial</Link></section>))}</div>}</div>);
}
