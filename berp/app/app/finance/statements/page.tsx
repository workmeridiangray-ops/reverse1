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
export const metadata: Metadata = { title: "Financial statements" };
export default async function Statements({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(); if (!can(ctx.role, ...FIN)) redirect("/app"); const sb = await createClient();
  const now = new Date(), y = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, ok = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined), to = ok(q.to) ?? now.toISOString().slice(0, 10), from = ok(q.from) ?? `${y}-04-01`;
  const [{ data: pl }, { data: bs }, { data: val }] = await Promise.all([sb.rpc("account_balances", { p_from: from, p_to: to }), sb.rpc("account_balances", { p_from: null, p_to: to }), sb.from("stock_valuation").select("value_paise").limit(1000)]);
  type R = { account_id: string; code: string; name: string; type: string; balance_paise: number }; const P = (pl ?? []) as R[], B = (bs ?? []) as R[];
  const of = (rows: R[], t: string, sign: number) => rows.filter((r) => r.type === t && Number(r.balance_paise) !== 0).map((r) => ({ ...r, v: sign * Number(r.balance_paise) })), sum = (rows: { v: number }[]) => rows.reduce((a, r) => a + r.v, 0);
  const inc = of(P, "income", -1), exp = of(P, "expense", 1), cogs = exp.filter((e) => e.code === "5000"), other = exp.filter((e) => e.code !== "5000"), as = of(B, "asset", 1), li = of(B, "liability", -1), eq = of(B, "equity", -1), earned = sum(of(B, "income", -1)) - sum(of(B, "expense", 1));
  const Sec = ({ t, rows, total }: { t: string; rows: (R & { v: number })[]; total?: string }) => <><tr><th scope="rowgroup" colSpan={2} className="pt-3 text-left">{t}</th></tr>{rows.map((r) => <tr key={r.account_id}><td><Link className="text-brand underline" href={`/app/finance/ledger?account=${r.account_id}&to=${to}`}>{r.code} {r.name}</Link></td><td className="text-right"><Money paise={r.v} /></td></tr>)}{total && <tr className="font-semibold"><td>{total}</td><td className="text-right"><Money paise={sum(rows)} /></td></tr>}</>;
  const invLedger = Number(B.find((r) => r.code === "1200")?.balance_paise ?? 0), stock = (val ?? []).reduce((a: number, v: any) => a + Number(v.value_paise), 0);
  return (
    <><PageHeader title="Financial statements" sub={`From posted journals, ${from} to ${to}.`} /><NavF /><form className="card mb-4 flex flex-wrap items-end gap-3 p-4"><label className="text-sm">From<input name="from" type="date" defaultValue={from} className="input mt-1" /></label><label className="text-sm">To / as at<input name="to" type="date" defaultValue={to} className="input mt-1" /></label><button className="btn btn-primary">Show</button></form>
      <div className="grid gap-4 lg:grid-cols-2"><section className="card p-6" aria-label="Profit and loss"><h2 className="font-semibold">Profit and loss</h2><table className="w-full text-sm"><tbody><Sec t="Income" rows={inc} total="Total income" /><Sec t="Cost of sales" rows={cogs} /><tr className="font-semibold"><td>Gross profit</td><td className="text-right"><Money paise={sum(inc) - sum(cogs)} /></td></tr><Sec t="Other expenses" rows={other} total="Total other expenses" /><tr className="border-t border-line text-base font-semibold"><td className="pt-2">Net profit</td><td className="pt-2 text-right"><Money paise={sum(inc) - sum(exp)} /></td></tr></tbody></table></section>
        <section className="card p-6" aria-label="Balance sheet"><h2 className="font-semibold">Balance sheet as at {to}</h2><table className="w-full text-sm"><tbody><Sec t="Assets" rows={as} total="Total assets" /><Sec t="Liabilities" rows={li} total="Total liabilities" /><Sec t="Equity" rows={eq} /><tr><td>Profit to date</td><td className="text-right"><Money paise={earned} /></td></tr><tr className="border-t border-line text-base font-semibold"><td className="pt-2">Liabilities and equity</td><td className="pt-2 text-right"><Money paise={sum(li) + sum(eq) + earned} /></td></tr></tbody></table><p className={`mt-3 text-sm ${sum(as) === sum(li) + sum(eq) + earned ? "text-ok" : "text-danger"}`}>{sum(as) === sum(li) + sum(eq) + earned ? "The balance sheet balances." : "The balance sheet does not balance; contact support."}</p></section></div>
      {(val?.length ?? 0) < 1000 && <p className="mt-4 text-sm text-muted">Stock check: the ledger holds <Money paise={invLedger} />; stock on the shelf at current cost is <Money paise={stock} />. Goods in transit, price differences on supplier bills and rounding explain any gap.</p>}</>
  );
}
