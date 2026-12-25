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
export const metadata: Metadata = { title: "Quotations" };
const ST = ["draft", "sent", "accepted", "rejected", "superseded"];
export default async function Quotations({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(), sb = await createClient(), n = pageOf(q.page);
  let query = sb.from("quotations").select("id,number,version,status,valid_until,customers(name)").order("created_at", { ascending: false });
  query = q.status && ST.includes(q.status) ? query.eq("status", q.status) : query.neq("status", "superseded");
  const { data } = await query.range(...rangeOf(n)); const today = new Date().toISOString().slice(0, 10);
  return (
    <><PageHeader title="Quotations" actions={can(ctx.role, "owner", "manager", "sales") && <LinkBtn primary href="/app/quotations/new">New quotation</LinkBtn>} /><Flash ok={q.ok} error={q.error} />
      <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-2"><Link className={`btn ${!q.status ? "btn-primary" : ""}`} href="/app/quotations">Current</Link>{ST.map((s) => <Link key={s} className={`btn ${q.status === s ? "btn-primary" : ""}`} href={`/app/quotations?status=${s}`}>{s}</Link>)}</nav><SavedViews page="/app/quotations" query={{ status: q.status }} />
      {data?.length ? <Table head={["Quotation", "Customer", "Valid until", "Status"]}>{data.slice(0, PAGE).map((x: any) => <tr key={x.id}><td className="td"><Link className="font-medium text-brand underline" href={`/app/quotations/${x.id}`}>{x.number} v{x.version}</Link></td><td className="td">{x.customers?.name}</td><td className="td">{x.valid_until}{x.valid_until < today && ["draft", "sent"].includes(x.status) && <span className="ml-1 text-danger">expired</span>}</td><td className="td"><Status value={x.status} /></td></tr>)}</Table> : <Empty title="No quotations found" />}
      <Pager page={n} more={(data?.length ?? 0) > PAGE} path="/app/quotations" params={{ status: q.status }} /></>
  );
}
