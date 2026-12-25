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
export const metadata: Metadata = { title: "Pick list" };
export default async function Pick({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params, q = await searchParams, ctx = await requireCtx(), sb = await createClient(), edit = can(ctx.role, "owner", "manager", "warehouse");
  const { data: p } = await sb.from("pick_lists").select("*, sales_orders(id,number,customers(name))").eq("id", id).maybeSingle(); if (!p) notFound();
  const { data: raw } = await sb.from("pick_lines").select("*").eq("pick_id", id);
  const ids = [...new Set((raw ?? []).map((l: any) => l.item_id))], [{ data: items }, { data: bins }] = await Promise.all([sb.from("items").select("id,sku,name,unit").in("id", ids), sb.from("bins").select("id,code").in("id", (raw ?? []).map((l: any) => l.bin_id).filter(Boolean))]);
  const ls = (raw ?? []).map((l: any) => ({ ...l, it: items?.find((i: any) => i.id === l.item_id) as any, bin: (bins?.find((b: any) => b.id === l.bin_id) as any)?.code ?? "No bin" })).sort((a: any, b: any) => a.bin.localeCompare(b.bin)); const hid = <input type="hidden" name="id" value={id} />;
  return (
    <><PageHeader title={p.number} sub={`${p.sales_orders?.number} · ${p.sales_orders?.customers?.name}`} actions={<><Status value={p.status} /><LinkBtn href={`/app/sales/${p.sales_orders?.id}`}>Open order</LinkBtn></>} /><Flash ok={q.ok} error={q.error} />
      <form action={ops.confirmPick}>{hid}<Table head={["Bin", "Item", "To pick", "Picked"]} numeric={[2, 3]}>{ls.map((l: any) => <tr key={l.id}><td className="td font-mono">{l.bin}</td><td className="td">{l.it?.sku} · {l.it?.name}</td><td className="td num"><Qty v={l.qty} /> {l.it?.unit}</td><td className="td num">{p.status === "open" && edit ? <input name={`pk_${l.id}`} defaultValue={Number(l.qty)} inputMode="decimal" aria-label={`Picked ${l.it?.sku} from ${l.bin}`} className="input w-24" /> : l.picked == null ? "—" : <Qty v={l.picked} />}</td></tr>)}</Table>{p.status === "open" && edit && <div className="mt-4"><SubmitButton>Confirm pick</SubmitButton></div>}</form>
      {edit && p.status === "picked" && <form action={ops.packPick} className="card mt-4 flex flex-wrap items-end gap-3 p-5">{hid}<label className="text-sm">Packages<input name="packages" type="number" min={1} required defaultValue={1} className="input mt-1 w-28" /></label><label className="text-sm">Total weight (kg)<input name="weight" inputMode="decimal" className="input mt-1 w-32" /></label><SubmitButton>Mark as packed</SubmitButton></form>}
      {edit && p.status === "packed" && <form action={ops.shipPick} className="card mt-4 flex flex-wrap items-end gap-3 p-5">{hid}<p className="w-full text-sm">{p.packages} package(s){p.weight_kg ? `, ${Number(p.weight_kg)} kg` : ""}</p><label className="text-sm">Carrier / AWB reference<input name="carrier" className="input mt-1" /></label><SubmitButton>Ship</SubmitButton></form>}
      {p.dispatch_id && <p className="mt-4"><a className="text-brand underline" href={`/doc/dispatch/${p.dispatch_id}`} target="_blank" rel="noreferrer">Delivery note</a></p>}
      {edit && ["open", "picked", "packed"].includes(p.status) && <form action={ops.cancelPick} className="mt-6">{hid}<SubmitButton variant="danger">Cancel pick list</SubmitButton></form>}</>
  );
}
