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
export const metadata: Metadata = { title: "Attendance" };
export default async function Attendance({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(); if (!can(ctx.role, "owner", "manager")) redirect("/app/people"); const sb = await createClient(), today = new Date().toISOString().slice(0, 10), day = q.day && /^\d{4}-\d{2}-\d{2}$/.test(q.day) ? q.day : today;
  const [{ data: es }, { data: at }] = await Promise.all([sb.from("employees").select("id,code,full_name,joined_on,left_on").order("code").limit(1000), sb.from("attendance").select("*").eq("day", day)]);
  const rows = (es ?? []).filter((e: any) => e.joined_on <= day && (!e.left_on || e.left_on >= day));
  return (<><PageHeader title="Attendance" /><PeopleNav /><Flash ok={q.rows ? `${q.rows} rows imported.` : q.ok} error={q.error} /><form className="mb-4 flex items-end gap-2"><label className="text-sm">Day<input name="day" type="date" defaultValue={day} max={today} className="input mt-1" /></label><button className="btn">Show</button></form>
    <form action={ops.markDay}><input type="hidden" name="day" value={day} /><Table head={["Employee", "Status", "Hours"]}>{rows.map((e: any) => { const a = (at ?? []).find((x: any) => x.employee_id === e.id) as any; return <tr key={e.id}><td className="td">{e.code} · {e.full_name}</td><td className="td"><select name={`st_${e.code}`} defaultValue={a?.status ?? ""} aria-label={`Status of ${e.full_name}`} className="input w-36"><option value="">Not marked</option>{["present", "half", "absent", "leave", "holiday"].map((s) => <option key={s}>{s}</option>)}</select></td><td className="td"><input name={`hr_${e.code}`} defaultValue={a?.hours ?? ""} inputMode="decimal" aria-label={`Hours of ${e.full_name}`} className="input w-24" /></td></tr>; })}{!rows.length && <tr><td className="td text-muted" colSpan={3}>Nobody was employed on this day.</td></tr>}</Table><div className="mt-4"><SubmitButton>Save attendance</SubmitButton></div></form>
    <form action={ops.importAttendance} className="card mt-6 flex flex-wrap items-end gap-3 p-4"><label className="text-sm">Import from a CSV (employee_code, date, status, hours)<input name="file" type="file" required accept=".csv,text/csv" className="input mt-1 py-2" /></label><SubmitButton variant="plain">Import attendance</SubmitButton></form></>);
}
