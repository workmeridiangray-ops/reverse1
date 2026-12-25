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
export const metadata: Metadata = { title: "Stock counts" };
export default async function Counts({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(), sb = await createClient(), n = pageOf(q.page);
  const [{ data }, { data: ws }] = await Promise.all([sb.from("stock_counts").select("id,number,status,created_at,warehouses(name)").order("created_at", { ascending: false }).range(...rangeOf(n)), sb.from("warehouses").select("id,name").eq("active", true)]);
  return (<><PageHeader title="Stock counts" sub="Count what is on the shelf. A manager posts the differences." /><Flash ok={q.ok} error={q.error} />{data?.length ? <Table head={["Count", "Warehouse", "Started", "Status"]}>{data.slice(0, PAGE).map((c: any) => <tr key={c.id}><td className="td"><Link className="text-brand underline" href={`/app/inventory/counts/${c.id}`}>{c.number}</Link></td><td className="td">{c.warehouses?.name}</td><td className="td">{String(c.created_at).slice(0, 10)}</td><td className="td"><Status value={c.status} /></td></tr>)}</Table> : <Empty title="No counts yet" />}<Pager page={n} more={(data?.length ?? 0) > PAGE} path="/app/inventory/counts" />
    {can(ctx.role, "owner", "manager", "warehouse") && <form action={ops.startCount} className="card mt-4 flex flex-wrap items-end gap-2 p-4"><label className="text-sm">Warehouse<select name="warehouse" className="input mt-1">{(ws ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label><SubmitButton>Start a count</SubmitButton></form>}</>);
}
