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
import { OPENING_COLUMNS } from "@/lib/rules/opening";
export const metadata: Metadata = { title: "Opening balances" };
const KINDS: [keyof typeof OPENING_COLUMNS, string][] = [["customer", "What customers owe you (unpaid invoices)"], ["supplier", "What you owe suppliers (unpaid bills)"], ["stock", "Stock on the shelf"], ["account", "Bank, loans and other accounts"]];
export default async function Opening({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(); if (!can(ctx.role, "owner", "accountant")) redirect("/app/finance");
  return (<><PageHeader title="Opening balances" sub="Bring your position over from your old system. Each file is imported completely or not at all. Owner equity is worked out for you." /><NavF /><Flash ok={q.rows ? `${q.rows} rows imported.` : q.ok} error={q.error} />
    <form action={ops.importOpening} className="card max-w-xl space-y-4 p-6"><Field label="What are you bringing over?" name="kind"><select id="kind" name="kind" className="input">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label="Opening date" name="date" hint="Usually the last day before you start using BERP."><TextInput name="date" type="date" required /></Field><Field label="CSV file" name="file"><input id="file" name="file" type="file" required accept=".csv,text/csv" className="input py-2" /></Field><SubmitButton>Import opening balances</SubmitButton></form>
    <h2 className="mb-2 mt-8 font-semibold">Columns</h2><ul className="space-y-2 text-sm">{KINDS.map(([k, l]) => <li key={k}><strong>{l}:</strong> <code>{OPENING_COLUMNS[k].cols.join(",")}</code></li>)}</ul></>);
}
