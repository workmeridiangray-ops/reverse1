import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site";
export const metadata: Metadata = { title: "Solutions" };
const S: [string, string][] = [["Trading and distribution", "Quote, reserve, buy what is short, pick, ship and collect. See which customers owe you and which suppliers deliver late."], ["Food, pharma and other dated goods", "Batches with expiry ship oldest first, expired stock is refused, and any batch can be traced to the customers who received it."], ["Equipment and electronics", "Follow each serial number from supplier to customer and back."], ["Service and project companies", "Plan tasks, approve time and expenses, bill by milestone and compare cost with budget."], ["Companies with several branches", "Separate warehouses, transfers with goods in transit and sales by branch."]];
export default function Solutions() {
  return <><SiteHeader /><main id="main" className="mx-auto max-w-page px-4 py-14"><h1 className="text-3xl font-semibold tracking-tight">Solutions</h1><div className="mt-8 grid gap-4 md:grid-cols-2">{S.map(([t, d]) => <section key={t} className="card p-6"><h2 className="font-semibold">{t}</h2><p className="mt-1 text-muted">{d}</p></section>)}</div><p className="mt-8 max-w-prose text-muted">BERP does not cover production planning, restaurant tills, schools, hospitals, payroll or GST return filing. <Link className="text-brand underline" href="/contact">Ask us</Link> if you are unsure it fits.</p></main><SiteFooter /></>;
}
