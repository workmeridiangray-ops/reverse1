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
import { LineGrid } from "@/components/ui/LineGrid";
export const metadata: Metadata = { title: "New quotation" };
export default async function NewQuote({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(); if (!can(ctx.role, "owner", "manager", "sales")) redirect("/app/quotations"); const sb = await createClient();
  const [{ data: cs }, { data: ws }, { data: items }] = await Promise.all([sb.from("customers").select("id,name").eq("active", true).order("name").limit(1000), sb.from("warehouses").select("id,name").eq("active", true).order("name"), sb.from("items").select("id,sku,name,unit").eq("active", true).order("sku").limit(1000)]);
  const { data: old } = q.revise ? await sb.from("quotations").select("*, quotation_lines(*)").eq("id", q.revise).maybeSingle() : { data: null };
  const { data: enq } = q.enquiry ? await sb.from("enquiries").select("*").eq("id", q.enquiry).maybeSingle() : { data: null };
  const lines = ((old?.quotation_lines ?? []) as any[]).sort((a, b) => a.line_no - b.line_no), plus = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10);
  return (
    <><PageHeader title={old ? `Revise ${old.number} (becomes v${old.version + 1})` : "New quotation"} sub={enq ? `For ${enq.contact_name}: ${enq.details}` : "Prices are frozen when you save. Changing them later makes a new version."} /><Flash error={q.error} />
      <form action={ops.saveQuotation} className="card space-y-6 p-6"><input type="hidden" name="revises" value={old?.id ?? ""} /><input type="hidden" name="enquiry" value={enq?.id ?? ""} />
        <div className="grid gap-4 sm:grid-cols-3"><Field label="Customer" name="customer"><select id="customer" name="customer" required defaultValue={old?.customer_id ?? enq?.customer_id ?? ""} className="input"><option value="">Select…</option>{(cs ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Ship from" name="warehouse"><select id="warehouse" name="warehouse" required defaultValue={old?.warehouse_id} className="input">{(ws ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field><Field label="Valid until" name="valid"><TextInput name="valid" type="date" required defaultValue={plus} /></Field></div>
        <LineGrid items={items ?? []} price values={lines} /><Field label="Notes for the customer" name="notes"><textarea id="notes" name="notes" rows={2} defaultValue={old?.notes} className="input py-2" /></Field><SubmitButton>Save quotation</SubmitButton></form></>
  );
}
