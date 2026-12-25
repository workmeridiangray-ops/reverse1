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
import { FinanceNav as NavF } from "@/components/finance-nav";
const FIN = ["owner", "manager", "accountant", "viewer"] as const;
export const metadata: Metadata = { title: "Supplier bills" };
export default async function Bills({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(); if (!can(ctx.role, ...FIN)) redirect("/app"); const sb = await createClient(), n = pageOf(q.page);
  const { data } = await sb.from("supplier_bills").select("*, suppliers(name), purchase_orders(id,number,suppliers(name))").order("created_at", { ascending: false }).range(...rangeOf(n));
  return (<><PageHeader title="Supplier bills" /><NavF /><Flash ok={q.ok} error={q.error} /><Table head={["Bill", "Supplier", "Order", "Total", "Paid", "Returned", "Owed", ""]} numeric={[3, 4, 5, 6]}>{(data ?? []).slice(0, PAGE).map((b: any) => { const owe = Number(b.total_paise) - Number(b.paid_paise) - Number(b.debited_paise); return <tr key={b.id}><td className="td">{b.number}<div className="text-xs text-muted">{b.supplier_ref} · {b.bill_date}</div></td><td className="td">{b.suppliers?.name ?? b.purchase_orders?.suppliers?.name}</td><td className="td">{b.purchase_orders ? <Link className="text-brand underline" href={`/app/purchasing/${b.purchase_orders.id}`}>{b.purchase_orders.number}</Link> : "Opening balance"}</td><td className="td num"><Money paise={Number(b.total_paise)} /></td><td className="td num"><Money paise={Number(b.paid_paise)} /></td><td className="td num"><Money paise={Number(b.debited_paise)} /></td><td className="td num"><Money paise={owe} /></td><td className="td">{owe > 0 && can(ctx.role, "owner", "accountant") && <form action={ops.payOpenBill} className="flex gap-1"><input type="hidden" name="bill" value={b.id} /><input name="amount" required inputMode="decimal" defaultValue={(owe / 100).toFixed(2)} aria-label={`Pay ${b.number}`} className="input w-28" /><button className="btn">Pay</button></form>}</td></tr>; })}{!data?.length && <tr><td className="td text-muted" colSpan={8}>No supplier bills.</td></tr>}</Table><Pager page={n} more={(data?.length ?? 0) > PAGE} path="/app/finance/bills" /></>);
}
