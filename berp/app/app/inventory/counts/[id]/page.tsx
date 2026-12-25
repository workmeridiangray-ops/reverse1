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
export const metadata: Metadata = { title: "Stock count" };
export default async function Count({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params, q = await searchParams, ctx = await requireCtx(), sb = await createClient(), n = pageOf(q.page), edit = can(ctx.role, "owner", "manager", "warehouse");
  const { data: c } = await sb.from("stock_counts").select("*, warehouses(name)").eq("id", id).maybeSingle(); if (!c) notFound();
  const { data: ls } = await sb.from("stock_count_lines").select("*, items(sku,name,unit), stock_lots(lot_code)").eq("count_id", id).order("item_id").order("id").range(...rangeOf(n)); const open = c.status === "open", hid = <input type="hidden" name="id" value={id} />;
  return (
    <><PageHeader title={c.number} sub={`${c.warehouses?.name} · leave a line empty to skip it. Stock that moves while you count is allowed for.`} actions={<Status value={c.status} />} /><Flash ok={q.ok} error={q.error} />
      <form action={ops.saveCount}>{hid}<input type="hidden" name="page" value={n} /><Table head={["Item", "Lot", "System", "Counted", "Difference"]} numeric={[2, 3, 4]}>{(ls ?? []).slice(0, PAGE).map((l: any) => <tr key={l.id}><td className="td">{l.items?.sku} · {l.items?.name}</td><td className="td font-mono">{l.stock_lots?.lot_code ?? "—"}</td><td className="td num"><Qty v={l.system_qty} /></td><td className="td num">{open && edit ? <input name={`ct_${l.id}`} defaultValue={l.counted_qty == null ? "" : Number(l.counted_qty)} inputMode="decimal" aria-label={`Counted ${l.items?.sku}${l.stock_lots ? ` lot ${l.stock_lots.lot_code}` : ""}`} className="input w-24" /> : l.counted_qty == null ? "Skipped" : <Qty v={l.counted_qty} />}</td><td className="td num">{l.counted_qty == null ? "" : <Qty v={Number(l.counted_qty) - Number(l.system_qty)} />}</td></tr>)}</Table>{open && edit && <div className="mt-4"><SubmitButton>Save count</SubmitButton></div>}</form><Pager page={n} more={(ls?.length ?? 0) > PAGE} path={`/app/inventory/counts/${id}`} />
      {open && <div className="mt-6 flex gap-3">{can(ctx.role, "owner", "manager") && <form action={ops.postCount}>{hid}<SubmitButton>Post differences</SubmitButton></form>}{edit && <form action={ops.cancelCount}>{hid}<SubmitButton variant="danger">Cancel count</SubmitButton></form>}</div>}</>
  );
}
