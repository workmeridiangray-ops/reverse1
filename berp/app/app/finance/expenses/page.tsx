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
export const metadata: Metadata = { title: "Expenses and accounts" };
export default async function Expenses({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(); if (!can(ctx.role, ...FIN)) redirect("/app"); const sb = await createClient(), n = pageOf(q.page), post = can(ctx.role, "owner", "accountant");
  const [{ data }, { data: ac }] = await Promise.all([sb.from("expenses").select("*, accounts(name)").order("spent_on", { ascending: false }).range(...rangeOf(n)), sb.from("accounts").select("id,code,name,type,active,system_key").order("code")]);
  return (<><PageHeader title="Expenses and accounts" sub="Costs paid straight from the bank, such as rent or fuel." /><NavF /><Flash ok={q.ok} error={q.error} /><Table head={["Expense", "Date", "What for", "Account", "Net", "GST"]} numeric={[4, 5]}>{(data ?? []).slice(0, PAGE).map((e: any) => <tr key={e.id}><td className="td font-mono">{e.number}</td><td className="td">{e.spent_on}</td><td className="td">{e.description}</td><td className="td">{e.accounts?.name}</td><td className="td num"><Money paise={Number(e.net_paise)} /></td><td className="td num"><Money paise={Number(e.tax_paise)} /></td></tr>)}{!data?.length && <tr><td className="td text-muted" colSpan={6}>No expenses yet.</td></tr>}</Table><Pager page={n} more={(data?.length ?? 0) > PAGE} path="/app/finance/expenses" />
    {post && <form action={ops.recordExpense} className="card mt-6 grid gap-4 p-6 sm:grid-cols-3"><h2 className="font-semibold sm:col-span-3">Record an expense</h2><Field label="Expense account" name="account"><select id="account" name="account" required defaultValue="" className="input"><option value="" disabled>Choose…</option>{(ac ?? []).filter((a: any) => a.type === "expense" && a.active && !["cogs", "stock_loss"].includes(a.system_key)).map((a: any) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></Field><Field label="Date" name="date"><TextInput name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></Field><Field label="What for" name="description"><TextInput name="description" required minLength={3} /></Field><Field label="Amount before GST (₹)" name="net"><TextInput name="net" required inputMode="decimal" /></Field><Field label="GST you can claim (₹)" name="tax"><TextInput name="tax" inputMode="decimal" /></Field><Field label="Payment reference" name="reference"><TextInput name="reference" /></Field><div className="sm:col-span-3"><SubmitButton>Record expense</SubmitButton></div></form>}
    <h2 className="mb-2 mt-8 font-semibold">Chart of accounts</h2><Table head={["Code", "Account", "Type"]}>{(ac ?? []).map((a: any) => <tr key={a.id}><td className="td font-mono">{a.code}</td><td className="td">{a.name}</td><td className="td">{a.type}</td></tr>)}</Table>
    {post && <form action={ops.addAccount} className="card mt-3 flex flex-wrap items-end gap-2 p-4"><label className="text-sm">Code<input name="code" required pattern="[0-9]{3,6}" className="input mt-1 w-28" /></label><label className="text-sm">Account name<input name="name" required className="input mt-1" /></label><label className="text-sm">Type<select name="type" defaultValue="expense" className="input mt-1">{["asset", "liability", "equity", "income", "expense"].map((t) => <option key={t}>{t}</option>)}</select></label><SubmitButton variant="plain">Add account</SubmitButton></form>}</>);
}
