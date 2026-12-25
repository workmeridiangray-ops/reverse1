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
export const metadata: Metadata = { title: "Pick lists" };
export default async function Picks({ searchParams }: { searchParams: SP }) {
  const q = await searchParams; await requireCtx(); const sb = await createClient(), n = pageOf(q.page);
  const { data } = await sb.from("pick_lists").select("id,number,status,created_at,sales_orders(number,customers(name))").order("created_at", { ascending: false }).range(...rangeOf(n));
  return (<><PageHeader title="Pick lists" sub="Start one from a confirmed sales order." /><Flash ok={q.ok} error={q.error} />{data?.length ? <Table head={["Pick list", "Order", "Customer", "Status", "Created"]}>{data.slice(0, PAGE).map((p: any) => <tr key={p.id}><td className="td"><Link className="text-brand underline" href={`/app/inventory/picks/${p.id}`}>{p.number}</Link></td><td className="td">{p.sales_orders?.number}</td><td className="td">{p.sales_orders?.customers?.name}</td><td className="td"><Status value={p.status} /></td><td className="td">{String(p.created_at).slice(0, 10)}</td></tr>)}</Table> : <Empty title="No pick lists yet" />}<Pager page={n} more={(data?.length ?? 0) > PAGE} path="/app/inventory/picks" /></>);
}
