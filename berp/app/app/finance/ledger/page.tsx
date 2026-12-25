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
export const metadata: Metadata = { title: "Account ledger" };
export default async function Ledger({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(); if (!can(ctx.role, ...FIN)) redirect("/app"); const sb = await createClient(), n = pageOf(q.page), D = /^\d{4}-\d{2}-\d{2}$/;
  const { data: ac } = await sb.from("accounts").select("id,code,name").order("code"), to = q.to && D.test(q.to) ? q.to : new Date().toISOString().slice(0, 10), from = q.from && D.test(q.from) ? q.from : `${Number(to.slice(0, 4)) - 1}${to.slice(4)}`.replace("-02-29", "-02-28"), acc = (ac ?? []).find((a: any) => a.id === q.account) ?? ac?.[0];
  const { data } = acc ? await sb.rpc("account_ledger", { p_account: acc.id, p_from: from, p_to: to }).range(...rangeOf(n)) : { data: [] };
  const src: Record<string, (id: string) => string> = { invoice: (i) => `/app/invoices/${i}`, opening: () => "/app/finance/opening" };
  return (
    <><PageHeader title="Account ledger" /><NavF /><form className="card mb-4 flex flex-wrap items-end gap-3 p-4"><label className="text-sm">Account<select name="account" defaultValue={acc?.id} className="input mt-1">{(ac ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></label><label className="text-sm">From<input name="from" type="date" defaultValue={from} className="input mt-1" /></label><label className="text-sm">To<input name="to" type="date" defaultValue={to} className="input mt-1" /></label><button className="btn btn-primary">Show</button></form>
      <Table head={["Date", "Entry", "Memo", "Debit", "Credit", "Balance"]} numeric={[3, 4, 5]}>{((data as any[]) ?? []).slice(0, PAGE).map((r, i) => <tr key={i}><td className="td">{r.entry_date}</td><td className="td font-mono">{src[r.source_type] && r.source_id ? <Link className="text-brand underline" href={src[r.source_type]!(r.source_id)}>{r.number}</Link> : r.number}</td><td className="td">{r.memo}</td><td className="td num">{Number(r.debit_paise) > 0 && <Money paise={Number(r.debit_paise)} />}</td><td className="td num">{Number(r.credit_paise) > 0 && <Money paise={Number(r.credit_paise)} />}</td><td className="td num"><Money paise={Number(r.running_paise)} /></td></tr>)}{!(data as any[])?.length && <tr><td className="td text-muted" colSpan={6}>No entries in this period.</td></tr>}</Table><Pager page={n} more={((data as any[])?.length ?? 0) > PAGE} path="/app/finance/ledger" params={{ account: acc?.id, from, to }} /></>
  );
}
