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
export const metadata: Metadata = { title: "Bins" };
export default async function Bins({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(), sb = await createClient(), edit = can(ctx.role, "owner", "manager", "warehouse");
  const [{ data: bins }, { data: stock }, { data: ws }, { data: lv }] = await Promise.all([sb.from("bins").select("id,code,warehouse_id,warehouses(name)").eq("active", true).order("code").limit(1000), sb.from("bin_stock").select("*").order("bin_code").limit(1000), sb.from("warehouses").select("id,name").eq("active", true), sb.from("stock_levels").select("item_id,warehouse_id,sku,item_name,warehouse_name,on_hand").gt("on_hand", 0).order("sku").limit(1000)]);
  const inBins = new Map<string, number>(); for (const s of stock ?? []) inBins.set(`${s.item_id}${s.warehouse_id}`, (inBins.get(`${s.item_id}${s.warehouse_id}`) ?? 0) + Number(s.qty));
  const waiting = (lv ?? []).map((l: any) => ({ ...l, left: Number(l.on_hand) - (inBins.get(`${l.item_id}${l.warehouse_id}`) ?? 0) })).filter((l: any) => l.left > 0);
  return (
    <><PageHeader title="Bins and putaway" sub="Where stock sits inside each warehouse. Bins never change what stock is worth." actions={<LinkBtn href="/app/inventory">Inventory</LinkBtn>} /><Flash ok={q.ok} error={q.error} />
      <h2 className="mb-2 font-semibold">Waiting to be put away</h2>
      <Table head={["Item", "Warehouse", "Not in a bin", ""]} numeric={[2]}>{waiting.slice(0, 200).map((l: any) => { const opts = (bins ?? []).filter((b: any) => b.warehouse_id === l.warehouse_id); return <tr key={`${l.item_id}${l.warehouse_id}`}><td className="td">{l.sku} · {l.item_name}</td><td className="td">{l.warehouse_name}</td><td className="td num"><Qty v={l.left} /></td><td className="td">{edit && opts.length > 0 && <form action={ops.putAway} className="flex flex-wrap gap-1"><input type="hidden" name="item" value={l.item_id} /><input name="qty" required defaultValue={l.left} aria-label={`Quantity of ${l.sku} to put away`} className="input w-24" /><select name="to" aria-label={`Bin for ${l.sku}`} className="input w-28">{opts.map((b: any) => <option key={b.id} value={b.id}>{b.code}</option>)}</select><button className="btn">Put away</button></form>}</td></tr>; })}{!waiting.length && <tr><td className="td text-muted" colSpan={4}>Everything is in a bin.</td></tr>}</Table>
      <h2 className="mb-2 mt-8 font-semibold">In bins</h2>
      <Table head={["Bin", "Warehouse", "Item", "Qty", ""]} numeric={[3]}>{(stock ?? []).map((s: any) => { const opts = (bins ?? []).filter((b: any) => b.warehouse_id === s.warehouse_id && b.id !== s.bin_id); return <tr key={`${s.bin_id}${s.item_id}`}><td className="td font-mono">{s.bin_code}</td><td className="td">{s.warehouse_name}</td><td className="td">{s.sku} · {s.item_name}</td><td className="td num"><Qty v={s.qty} /></td><td className="td">{edit && opts.length > 0 && <form action={ops.putAway} className="flex flex-wrap gap-1"><input type="hidden" name="item" value={s.item_id} /><input type="hidden" name="from" value={s.bin_id} /><input name="qty" required aria-label={`Quantity of ${s.sku} to move from ${s.bin_code}`} className="input w-20" placeholder="Qty" /><select name="to" aria-label={`Move ${s.sku} from ${s.bin_code} to`} className="input w-28">{opts.map((b: any) => <option key={b.id} value={b.id}>{b.code}</option>)}</select><button className="btn">Move</button></form>}</td></tr>; })}{!stock?.length && <tr><td className="td text-muted" colSpan={5}>No bins in use.</td></tr>}</Table>
      {edit && <form action={ops.addBin} className="card mt-4 flex flex-wrap items-end gap-2 p-4"><label className="text-sm">Warehouse<select name="warehouse" className="input mt-1">{(ws ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label className="text-sm">Bin code<input name="code" required maxLength={20} pattern="[A-Za-z0-9._\-]{1,20}" className="input mt-1" placeholder="A-01-03" /></label><SubmitButton>Add bin</SubmitButton></form>}</>
  );
}
