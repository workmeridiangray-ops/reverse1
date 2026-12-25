import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCtx } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatInr, lineNet, lineTax } from "@/lib/rules/money";
import { amountInWords } from "@/lib/rules/words";
import { renderTemplate, type Placeholder } from "@/lib/rules/template";
import { PrintButton } from "@/components/ui/PrintButton";

export const metadata: Metadata = { title: "Document", robots: { index: false } };
const TYPES = { invoice: "Tax Invoice", order: "Sales Order", dispatch: "Delivery Note", po: "Purchase Order", quote: "Quotation" } as const;
const TEMPLATE_KEY = { invoice: "invoice", order: "sales_order", dispatch: "delivery_note", po: "purchase_order", quote: "sales_order" } as const;
type Line = { code: string; name: string; qty: number; unit?: string; price?: number; disc?: number; rate?: number; net?: number; tax?: number };

export default async function Doc({ params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params;
  if (!(type in TYPES)) notFound();
  const t = type as keyof typeof TYPES;
  const ctx = await requireCtx(); const sb = await createClient();
  const { data: co } = await sb.from("tenants").select("name,legal_name,address,gstin,phone,contact_email,bank_details").eq("id", ctx.tenant.id).single();

  let number = "", date = "", party = { name: "", gstin: "" as string | null }, partyLabel = "Bill to", lines: Line[] = [], notes = "", extra: [string, string][] = [];
  if (t === "invoice") {
    const { data: d } = await sb.from("invoices").select("*, customers(name,gstin), sales_orders(number)").eq("id", id).maybeSingle(); if (!d) notFound();
    const { data: ls } = await sb.from("invoice_lines").select("*, items(sku,name,unit)").eq("invoice_id", id);
    number = d.number; date = d.invoice_date; party = { name: d.customers?.name ?? "", gstin: d.customers?.gstin ?? null };
    lines = (ls ?? []).map((l: any) => ({ code: l.items?.sku, name: l.items?.name, qty: Number(l.qty), unit: l.items?.unit, price: Number(l.unit_price_paise), disc: l.discount_bp, rate: l.tax_rate_bp, net: Number(l.net_paise), tax: Number(l.tax_paise) }));
    extra = [["Order", d.sales_orders?.number ?? ""], ["Paid", formatInr(Number(d.paid_paise))], ["Credited", formatInr(Number(d.credited_paise))], ["Balance due", formatInr(Number(d.total_paise) - Number(d.paid_paise) - Number(d.credited_paise))]];
  } else if (t === "order") {
    const { data: d } = await sb.from("sales_orders").select("*, customers(name,gstin), warehouses(name)").eq("id", id).maybeSingle(); if (!d) notFound();
    const { data: ls } = await sb.from("sales_order_lines").select("*, items(sku,name,unit)").eq("order_id", id).order("line_no");
    number = d.number; date = d.order_date; party = { name: d.customers?.name ?? "", gstin: d.customers?.gstin ?? null }; notes = d.notes;
    lines = (ls ?? []).map((l: any) => { const n = lineNet(l.qty, Number(l.unit_price_paise), l.discount_bp); return { code: l.items?.sku, name: l.items?.name, qty: Number(l.qty), unit: l.items?.unit, price: Number(l.unit_price_paise), disc: l.discount_bp, rate: l.tax_rate_bp, net: n, tax: lineTax(n, l.tax_rate_bp) }; });
    extra = [["Ship from", d.warehouses?.name ?? ""], ["Status", d.status.replace(/_/g, " ")]];
  } else if (t === "quote") {
    const { data: d } = await sb.from("quotations").select("*, customers(name,gstin)").eq("id", id).maybeSingle(); if (!d) notFound();
    const { data: ls } = await sb.from("quotation_lines").select("*, items(sku,name,unit)").eq("quotation_id", id).order("line_no");
    number = `${d.number} v${d.version}`; date = String(d.created_at).slice(0, 10); party = { name: d.customers?.name ?? "", gstin: d.customers?.gstin ?? null }; partyLabel = "Quotation for"; notes = d.notes;
    lines = (ls ?? []).map((l: any) => { const n = lineNet(l.qty, Number(l.unit_price_paise), l.discount_bp); return { code: l.items?.sku, name: l.items?.name, qty: Number(l.qty), unit: l.items?.unit, price: Number(l.unit_price_paise), disc: l.discount_bp, rate: l.tax_rate_bp, net: n, tax: lineTax(n, l.tax_rate_bp) }; });
    extra = [["Valid until", d.valid_until]];
  } else if (t === "dispatch") {
    const { data: d } = await sb.from("dispatches").select("*, sales_orders(number, customers(name,gstin), warehouses(name))").eq("id", id).maybeSingle(); if (!d) notFound();
    const { data: ls } = await sb.from("dispatch_lines").select("qty, sales_order_lines(items(sku,name,unit))").eq("dispatch_id", id);
    number = d.number; date = String(d.created_at).slice(0, 10); party = { name: d.sales_orders?.customers?.name ?? "", gstin: d.sales_orders?.customers?.gstin ?? null }; partyLabel = "Deliver to";
    lines = (ls ?? []).map((l: any) => ({ code: l.sales_order_lines?.items?.sku, name: l.sales_order_lines?.items?.name, qty: Number(l.qty), unit: l.sales_order_lines?.items?.unit }));
    extra = [["Order", d.sales_orders?.number ?? ""], ["Carrier ref", d.carrier_ref ?? "—"], ["From", d.sales_orders?.warehouses?.name ?? ""]];
  } else {
    const { data: d } = await sb.from("purchase_orders").select("*, suppliers(name,gstin), warehouses(name)").eq("id", id).maybeSingle(); if (!d) notFound();
    const { data: ls } = await sb.from("purchase_order_lines").select("*, items(sku,name,unit)").eq("po_id", id);
    number = d.number; date = String(d.created_at).slice(0, 10); party = { name: d.suppliers?.name ?? "", gstin: d.suppliers?.gstin ?? null }; partyLabel = "Supplier";
    lines = (ls ?? []).map((l: any) => { const n = Math.round(Number(l.qty) * Number(l.unit_cost_paise)); return { code: l.items?.sku, name: l.items?.name, qty: Number(l.qty), unit: l.items?.unit, price: Number(l.unit_cost_paise), rate: l.tax_rate_bp, net: n, tax: lineTax(n, l.tax_rate_bp) }; });
    extra = [["Deliver to", d.warehouses?.name ?? ""]];
  }
  const priced = lines.some((l) => l.price !== undefined);
  const subtotal = lines.reduce((a, l) => a + (l.net ?? 0), 0), taxTotal = lines.reduce((a, l) => a + (l.tax ?? 0), 0), total = subtotal + taxTotal;
  const byRate = new Map<number, { net: number; tax: number }>();
  for (const l of lines) if (l.rate !== undefined) byRate.set(l.rate, { net: (byRate.get(l.rate)?.net ?? 0) + (l.net ?? 0), tax: (byRate.get(l.rate)?.tax ?? 0) + (l.tax ?? 0) });

  const { data: tpl } = await sb.rpc("template_for", { p_type: TEMPLATE_KEY[t], p_date: date });
  const tv = tpl && (tpl as any).id ? (tpl as any) : { header_text: "", footer_text: "", show_gstin: true, show_bank: true, show_tax_breakup: true, version: 0 };
  const vars: Partial<Record<Placeholder, string>> = {
    "company.name": co?.legal_name || co?.name || "", "company.address": co?.address ?? "", "company.gstin": co?.gstin ?? "", "company.phone": co?.phone ?? "", "company.email": co?.contact_email ?? "", "company.bank": co?.bank_details ?? "",
    "doc.number": number, "doc.date": date, "doc.total": priced ? formatInr(total) : "", "party.name": party.name, "party.gstin": party.gstin ?? "",
  };
  const header = renderTemplate(tv.header_text, vars), footer = renderTemplate(tv.footer_text, vars);

  return (
    <main className="mx-auto max-w-3xl p-4 print:max-w-none print:p-0">
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden"><Link className="btn" href="/app">Back to workspace</Link><PrintButton /><span className="text-sm text-muted">Template version {tv.version || "default"}</span></div>
      <article className="rounded-lg border border-line bg-white p-8 text-[13px] leading-5 print:rounded-none print:border-0 print:p-0" aria-label={`${TYPES[t]} ${number}`}>
        <header className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-lg font-semibold">{co?.legal_name || co?.name}</p>
            {co?.address && <p className="whitespace-pre-line">{co.address}</p>}
            {(co?.phone || co?.contact_email) && <p>{[co?.phone, co?.contact_email].filter(Boolean).join(" · ")}</p>}
            {tv.show_gstin && co?.gstin && <p>GSTIN: {co.gstin}</p>}
          </div>
          <div className="text-right"><p className="text-xl font-semibold tracking-tight">{TYPES[t].toUpperCase()}</p><p className="font-mono">{number}</p><p>{date}</p></div>
        </header>
        {header && <p className="mt-3 whitespace-pre-line">{header}</p>}
        <section className="mt-4 grid grid-cols-2 gap-4">
          <div><p className="text-xs font-semibold uppercase text-muted">{partyLabel}</p><p className="font-medium">{party.name}</p>{tv.show_gstin && party.gstin && <p>GSTIN: {party.gstin}</p>}</div>
          <div className="text-right">{extra.map(([k, v]) => <p key={k}><span className="text-muted">{k}:</span> {v}</p>)}</div>
        </section>
        <table className="mt-4 w-full border-collapse">
          <thead><tr className="border-y border-line text-left text-xs uppercase text-muted"><th className="py-2 pr-2">#</th><th className="pr-2">Item</th><th className="pr-2 text-right">Qty</th>{priced && <><th className="pr-2 text-right">Rate</th><th className="pr-2 text-right">Disc</th><th className="pr-2 text-right">Tax</th><th className="text-right">Amount</th></>}</tr></thead>
          <tbody>{lines.map((l, i) => <tr key={i} className="border-b border-line align-top"><td className="py-1.5 pr-2">{i + 1}</td><td className="pr-2"><span className="font-mono text-xs">{l.code}</span> {l.name}</td><td className="pr-2 text-right tabular-nums">{l.qty} {l.unit}</td>
            {priced && <><td className="pr-2 text-right tabular-nums">{formatInr(l.price ?? 0)}</td><td className="pr-2 text-right">{(l.disc ?? 0) / 100}%</td><td className="pr-2 text-right">{(l.rate ?? 0) / 100}%</td><td className="text-right tabular-nums">{formatInr(l.net ?? 0)}</td></>}</tr>)}</tbody>
        </table>
        {priced && (
          <section className="mt-3 flex justify-between gap-6">
            <div className="max-w-sm">{tv.show_tax_breakup && byRate.size > 0 && (
              <table className="w-full text-xs"><thead><tr className="text-left text-muted"><th>Tax rate</th><th className="text-right">Taxable</th><th className="text-right">GST</th></tr></thead><tbody>{[...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([r, v]) => <tr key={r}><td>{r / 100}%</td><td className="text-right tabular-nums">{formatInr(v.net)}</td><td className="text-right tabular-nums">{formatInr(v.tax)}</td></tr>)}</tbody></table>)}</div>
            <div className="min-w-[14rem]"><p className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatInr(subtotal)}</span></p><p className="flex justify-between"><span>GST</span><span className="tabular-nums">{formatInr(taxTotal)}</span></p><p className="mt-1 flex justify-between border-t border-line pt-1 text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatInr(total)}</span></p></div>
          </section>)}
        {priced && <p className="mt-3 text-xs"><span className="text-muted">Amount in words:</span> {amountInWords(total)}</p>}
        {notes && <p className="mt-3 whitespace-pre-line text-xs"><span className="text-muted">Notes:</span> {notes}</p>}
        {tv.show_bank && co?.bank_details && t === "invoice" && <p className="mt-3 whitespace-pre-line text-xs"><span className="text-muted">Bank details:</span> {co.bank_details}</p>}
        {footer && <p className="mt-4 whitespace-pre-line border-t border-line pt-3 text-xs">{footer}</p>}
        {t === "dispatch" && <div className="mt-10 grid grid-cols-2 gap-8 text-xs"><p className="border-t border-line pt-1">Received by (name, signature, date)</p><p className="border-t border-line pt-1">For {co?.legal_name || co?.name}</p></div>}
      </article>
    </main>
  );
}
