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
import { PeopleNav } from "@/components/people-nav";
export const metadata: Metadata = { title: "Employee" };
export default async function Employee({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params, q = await searchParams, ctx = await requireCtx(), sb = await createClient(), mgr = can(ctx.role, "owner", "manager");
  const { data: e } = await sb.from("employees").select("*").eq("id", id).maybeSingle(); if (!e) notFound();
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const [{ data: br }, { data: dp }, { data: ck }, { data: at }, { data: as }] = await Promise.all([sb.from("branches").select("id,name").eq("active", true), sb.from("departments").select("id,name").order("name"), sb.from("checklist_items").select("*").eq("employee_id", id).order("title"), sb.from("attendance").select("status,hours").eq("employee_id", id).gte("day", since), sb.from("assets").select("id,tag,name").eq("assigned_employee_id", id)]);
  const cnt = (s: string) => (at ?? []).filter((a: any) => a.status === s).length;
  return (<><PageHeader title={`${e.code} · ${e.full_name}`} sub={e.left_on ? `Left ${e.left_on}` : `Joined ${e.joined_on}`} /><PeopleNav /><Flash ok={q.ok} error={q.error} />
    {mgr && <form action={ops.saveEmployee} className="card grid gap-4 p-6 sm:grid-cols-3"><input type="hidden" name="id" value={id} /><Field label="Full name" name="name"><TextInput name="name" required defaultValue={e.full_name} /></Field><Field label="Job title" name="title"><TextInput name="title" defaultValue={e.job_title} /></Field><Field label="Email" name="email"><TextInput name="email" type="email" defaultValue={e.email ?? ""} /></Field><Field label="Phone" name="phone"><TextInput name="phone" defaultValue={e.phone ?? ""} /></Field>
      <Field label="Branch" name="branch"><select id="branch" name="branch" defaultValue={e.branch_id ?? ""} className="input"><option value="">—</option>{(br ?? []).map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field><Field label="Department" name="department"><select id="department" name="department" defaultValue={e.department_id ?? ""} className="input"><option value="">—</option>{(dp ?? []).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field><div className="sm:col-span-3"><SubmitButton>Save employee</SubmitButton></div></form>}
    <p className="mt-4 text-sm">Last 30 days: {cnt("present")} present, {cnt("half")} half days, {cnt("absent")} absent, {cnt("leave")} on leave.{!!as?.length && ` Holds: ${as.map((a: any) => `${a.tag} ${a.name}`).join(", ")}.`}</p>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">{(["joining", "exit"] as const).filter((ph) => ph === "joining" || e.left_on).map((ph) => <section key={ph} className="card p-5" aria-label={`${ph} checklist`}><h2 className="font-semibold">{ph === "joining" ? "Joining" : "Exit"} checklist</h2><ul className="mt-2 space-y-1 text-sm">{(ck ?? []).filter((c: any) => c.phase === ph).map((c: any) => <li key={c.id} className="flex items-center justify-between gap-2"><span className={c.done_at ? "text-muted line-through" : ""}>{c.title}</span>{mgr && <form action={ops.tickItem}><input type="hidden" name="employee" value={id} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="done" value={String(!c.done_at)} /><button className="btn min-h-0 py-1" aria-label={`${c.done_at ? "Reopen" : "Done"}: ${c.title}`}>{c.done_at ? "Reopen" : "Done"}</button></form>}</li>)}</ul>
      {mgr && <form action={ops.addCheck} className="mt-3 flex gap-2"><input type="hidden" name="employee" value={id} /><input type="hidden" name="phase" value={ph} /><input name="title" required minLength={2} placeholder="Add a step" aria-label={`Add ${ph} step`} className="input" /><button className="btn">Add</button></form>}</section>)}</div>
    {mgr && <Attachments entity="employee" id={id} back={`/app/people/${id}`} canAdd />}</>);
}
