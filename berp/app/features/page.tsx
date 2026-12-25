import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site";
export const metadata: Metadata = { title: "Features" };
const F: [string, string[]][] = [
  ["Sales", ["Enquiries and versioned quotations that turn into orders at the quoted price", "Stock reserved the moment an order is confirmed; shortages shown at once", "Amendments with a reason, partial deliveries, returns, credit notes and refunds"]],
  ["Purchasing", ["Requests from shortages or reorder levels, with supplier quotes side by side", "Partial receipts and bills matched to what actually arrived", "Returns to suppliers and on-time delivery reports"]],
  ["Warehouse", ["Bins, pick lists, packing and transfers with goods in transit", "Batches with expiry, serial numbers, barcodes and labels", "Stock counts that a manager approves before anything changes"]],
  ["Finance", ["Double-entry books that post themselves and always balance", "Profit and loss, balance sheet, account ledgers and ageing", "Closed periods stay closed; corrections are visible reversals"]],
  ["People and projects", ["Tasks, time, expenses and milestone billing", "Attendance, rosters, leave, joining and exit checklists", "Equipment register with service dates and work orders"]],
  ["Control", ["Seven roles, spending approvals, delegation and a full audit trail", "Two-step sign-in and a separate, sealed-off space for each company", "Custom fields, document templates, a read-only API and webhooks"]],
];
export default function Features() {
  return <><SiteHeader /><main id="main" className="mx-auto max-w-page px-4 py-14"><h1 className="text-3xl font-semibold tracking-tight">Features</h1><div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">{F.map(([t, l]) => <section key={t} className="card p-6"><h2 className="font-semibold">{t}</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{l.map((x) => <li key={x}>{x}</li>)}</ul></section>)}</div></main><SiteFooter /></>;
}
