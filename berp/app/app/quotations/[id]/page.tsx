import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireCtx, can } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Empty, Field, Flash, LinkBtn, Money, PageHeader, Qty, Status, Table, TextInput } from "@/components/ui/kit";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { Attachments, Pager, PAGE, pageOf, rangeOf, SavedViews } from "@/components/ui/more";
import * as ops from "@/app/app/ops-actions";
void [Link, notFound, redirect, can, Empty, Field, Flash, LinkBtn, Money, PageHeader, Qty, Status, Table, TextInput, SubmitButton, Attachments, Pager, PAGE, pageOf, rangeOf, SavedViews, ops];
type SP = Promise<Record<string, string | undefined>>;
import { lineNet, lineTax } from "@/lib/rules/money";
export const metadata: Metadata = { title: "Quotation" };
export default async function Quote({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params, q = await searchParams, ctx = await requireCtx(), sb = await createClient();
  const { data: x } = await sb.from("quotations").select("*, customers(name), enquiries(number)").eq("id", id).maybeSingle(); if (!x) notFound();
  const [{ data: ls }, { data: vs }] = await Promise.all([sb.from("quotation_lines").select("*, items(sku,name,unit)").eq("quotation_id", id).order("line_no"), sb.from("quotations").select("id,version,status,created_at").eq("number", x.number).order("version")]);
  const edit = can(ctx.role, "owner", "manager", "sales"); let total = 0;
  return (
    <><PageHeader title={`${x.number} v${x.version}`} sub={`${x.customers?.name} · valid until ${x.valid_until}${x.enquiries ? ` · from ${x.enquiries.number}` : ""}`} actions={<><Status value={x.status} /><a className="btn" href={`/doc/quote/${id}`} target="_blank" rel="noreferrer">Print</a>{edit && !["accepted", "superseded"].includes(x.status) && <LinkBtn href={`/app/quotations/new?revise=${id}`}>Revise</LinkBtn>}{x.order_id && <LinkBtn href={`/app/sales/${x.order_id}`}>Open order</LinkBtn>}</>} /><Flash ok={q.ok} error={q.error} />
      <Table head={["Item", "Qty", "Unit price", "Disc", "Tax", "Total"]} numeric={[1, 2, 3, 4, 5]}>{(ls ?? []).map((l: any) => { const n = lineNet(l.qty, Number(l.unit_price_paise), l.discount_bp), t = n + lineTax(n, l.tax_rate_bp); total += t; return <tr key={l.id}><td className="td">{l.items?.sku} · {l.items?.name}</td><td className="td num"><Qty v={l.qty} /> {l.items?.unit}</td><td className="td num"><Money paise={Number(l.unit_price_paise)} /></td><td className="td num">{l.discount_bp / 100}%</td><td className="td num">{l.tax_rate_bp / 100}%</td><td className="td num"><Money paise={t} /></td></tr>; })}<tr><td className="td num font-semibold" colSpan={5}>Total incl. tax</td><td className="td num font-semibold"><Money paise={total} /></td></tr></Table>
      {x.notes && <p className="mt-3 whitespace-pre-line text-sm">{x.notes}</p>}{x.reject_reason && <p className="mt-3 text-sm">Rejected: {x.reject_reason}</p>}
      {edit && x.status === "draft" && <form action={ops.sendQuote} className="mt-6"><input type="hidden" name="id" value={id} /><SubmitButton>Mark as sent</SubmitButton></form>}
      {edit && x.status === "sent" && <div className="mt-6 flex flex-wrap items-end gap-4"><form action={ops.acceptQuote}><input type="hidden" name="id" value={id} /><SubmitButton>Customer accepted — create order</SubmitButton></form><form action={ops.rejectQuote} className="flex items-end gap-2"><input type="hidden" name="id" value={id} /><label className="text-sm">Reason they said no<input name="reason" required minLength={3} className="input mt-1" /></label><SubmitButton variant="danger">Customer declined</SubmitButton></form></div>}
      {(vs?.length ?? 0) > 1 && <p className="mt-6 text-sm">Versions: {(vs ?? []).map((v: any) => <Link key={v.id} className="mr-3 text-brand underline" href={`/app/quotations/${v.id}`}>v{v.version} ({v.status})</Link>)}</p>}</>
  );
}
