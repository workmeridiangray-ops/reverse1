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
export const metadata: Metadata = { title: "Compare supplier quotes" };
export default async function Req({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params, q = await searchParams, ctx = await requireCtx(), sb = await createClient();
  const { data: r } = await sb.from("purchase_requests").select("*, items(sku,name,unit,cost_paise), warehouses(name)").eq("id", id).maybeSingle(); if (!r) notFound();
  const [{ data: qs }, { data: ss }] = await Promise.all([sb.from("supplier_quotes").select("*, suppliers(name)").eq("request_id", id).order("unit_cost_paise", { nullsFirst: false }), sb.from("suppliers").select("id,name").eq("active", true).order("name").limit(500)]);
  const open = r.status === "pending" && can(ctx.role, "owner", "manager", "purchasing"), best = (qs ?? []).find((x: any) => x.unit_cost_paise != null)?.unit_cost_paise, left = (ss ?? []).filter((s: any) => !(qs ?? []).some((x: any) => x.supplier_id === s.id));
  return (
    <><PageHeader title={`${r.number} · supplier quotes`} sub={`${Number(r.qty)} ${r.items?.unit} of ${r.items?.sku} ${r.items?.name} for ${r.warehouses?.name}`} actions={<Status value={r.status} />} /><Flash ok={q.ok} error={q.error} />
      <Table head={["Supplier", "Unit price", "Total", "Lead time", "Notes", ""]} numeric={[1, 2]}>{(qs ?? []).map((x: any) => <tr key={x.id}><td className="td font-medium">{x.suppliers?.name}{x.chosen && <span className="ml-2 text-ok">chosen</span>}</td><td className="td num">{x.unit_cost_paise == null ? "Waiting" : <><Money paise={Number(x.unit_cost_paise)} />{x.unit_cost_paise === best && <span className="ml-1 text-xs text-ok">lowest</span>}</>}</td><td className="td num">{x.unit_cost_paise != null && <Money paise={Math.round(Number(x.unit_cost_paise) * Number(r.qty))} />}</td><td className="td">{x.lead_days == null ? "—" : `${x.lead_days} days`}</td><td className="td">{x.notes}</td>
        <td className="td">{open && <div className="space-y-2"><form action={ops.recordQuote} className="flex flex-wrap gap-1"><input type="hidden" name="id" value={id} /><input type="hidden" name="quote" value={x.id} /><input name="cost" required inputMode="decimal" placeholder="Price ₹" aria-label={`Price from ${x.suppliers?.name}`} className="input w-24" /><input name="days" inputMode="numeric" placeholder="Days" aria-label={`Lead days from ${x.suppliers?.name}`} className="input w-20" /><input name="notes" placeholder="Notes" aria-label={`Notes from ${x.suppliers?.name}`} className="input w-28" /><button className="btn">Save</button></form>
          {x.unit_cost_paise != null && <form action={ops.chooseQuote} className="flex gap-1"><input type="hidden" name="id" value={id} /><input type="hidden" name="quote" value={x.id} />{x.unit_cost_paise !== best && <input name="reason" required minLength={5} placeholder="Why not the lowest?" aria-label={`Reason to choose ${x.suppliers?.name}`} className="input w-44" />}<button className="btn btn-primary">Order from {x.suppliers?.name}</button></form>}</div>}</td></tr>)}{!qs?.length && <tr><td className="td text-muted" colSpan={6}>No suppliers asked yet.</td></tr>}</Table>
      {open && left.length > 0 && <form action={ops.inviteQuotes} className="card mt-4 space-y-3 p-5"><input type="hidden" name="id" value={id} /><fieldset><legend className="font-semibold">Ask suppliers</legend><div className="mt-2 grid gap-1 sm:grid-cols-3">{left.map((s: any) => <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="supplier" value={s.id} className="h-5 w-5" />{s.name}</label>)}</div></fieldset><SubmitButton>Add to comparison</SubmitButton></form>}</>
  );
}
