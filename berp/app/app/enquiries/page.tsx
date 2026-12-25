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
export const metadata: Metadata = { title: "Enquiries" };
export default async function Enquiries({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(), sb = await createClient(), n = pageOf(q.page), edit = can(ctx.role, "owner", "manager", "sales");
  const [{ data }, { data: cs }] = await Promise.all([sb.from("enquiries").select("*").order("created_at", { ascending: false }).range(...rangeOf(n)), sb.from("customers").select("id,name").eq("active", true).order("name").limit(1000)]);
  return (
    <><PageHeader title="Enquiries" sub="First contact, before a quotation." /><Flash ok={q.ok} error={q.error} />
      {data?.length ? <Table head={["Enquiry", "From", "What they need", "Status", ""]}>{data.slice(0, PAGE).map((e: any) => <tr key={e.id}><td className="td font-mono">{e.number}</td><td className="td">{e.contact_name}<div className="text-xs text-muted">{e.contact}</div></td><td className="td whitespace-pre-line">{e.details}</td><td className="td"><Status value={e.status} />{e.lost_reason && <div className="text-xs text-muted">{e.lost_reason}</div>}</td>
        <td className="td">{edit && ["open", "quoted"].includes(e.status) && <div className="flex flex-wrap gap-2"><LinkBtn href={`/app/quotations/new?enquiry=${e.id}`}>Quote</LinkBtn><form action={ops.loseEnquiry} className="flex gap-1"><input type="hidden" name="id" value={e.id} /><input name="reason" required minLength={3} placeholder="Why lost" aria-label={`Why ${e.number} was lost`} className="input w-32" /><button className="btn">Lost</button></form></div>}</td></tr>)}</Table> : <Empty title="No enquiries yet" hint="Record who asked and what for, then quote in one click." />}
      <Pager page={n} more={(data?.length ?? 0) > PAGE} path="/app/enquiries" />
      {edit && <form action={ops.addEnquiry} className="card mt-6 grid gap-4 p-6 sm:grid-cols-2"><h2 className="font-semibold sm:col-span-2">New enquiry</h2><Field label="Contact name" name="name"><TextInput name="name" required minLength={2} /></Field><Field label="Phone or email" name="contact"><TextInput name="contact" /></Field>
        <Field label="Existing customer" name="customer"><select id="customer" name="customer" className="input"><option value="">Not yet a customer</option>{(cs ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field><Field label="What they need" name="details"><textarea id="details" name="details" required minLength={3} rows={2} className="input py-2" /></Field><div className="sm:col-span-2"><SubmitButton>Save enquiry</SubmitButton></div></form>}</>
  );
}
