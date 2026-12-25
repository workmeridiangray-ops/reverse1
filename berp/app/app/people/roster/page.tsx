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
export const metadata: Metadata = { title: "Roster" };
export default async function Roster({ searchParams }: { searchParams: SP }) {
  const q = await searchParams, ctx = await requireCtx(), sb = await createClient(), mgr = can(ctx.role, "owner", "manager"), base = new Date(q.week && /^\d{4}-\d{2}-\d{2}$/.test(q.week) && !Number.isNaN(Date.parse(q.week)) ? q.week : new Date().toISOString().slice(0, 10)), mon = new Date(+base - ((base.getUTCDay() + 6) % 7) * 864e5), days = Array.from({ length: 7 }, (_, i) => new Date(+mon + i * 864e5).toISOString().slice(0, 10)), wk = days[0]!, mv = (n: number) => new Date(+mon + n * 864e5).toISOString().slice(0, 10);
  const [{ data: es }, { data: sh }] = await Promise.all([sb.from("employees").select("id,code,full_name").is("left_on", null).order("code").limit(500), sb.from("shifts").select("*").gte("day", wk).lte("day", days[6]!).order("starts")]);
  return (<><PageHeader title="Roster" sub={`Week of ${wk}`} actions={<><LinkBtn href={`/app/people/roster?week=${mv(-7)}`}>Previous week</LinkBtn><LinkBtn href={`/app/people/roster?week=${mv(7)}`}>Next week</LinkBtn></>} /><PeopleNav /><Flash ok={q.ok} error={q.error} />
    <Table head={["Employee", ...days.map((d) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d).getUTCDay()]} ${d.slice(8)}`)]}>{(es ?? []).map((e: any) => <tr key={e.id}><td className="td font-medium">{e.full_name}</td>{days.map((d) => <td key={d} className="td text-xs">{(sh ?? []).filter((s: any) => s.employee_id === e.id && s.day === d).map((s: any) => <span key={s.id} className="flex items-center gap-1">{s.starts.slice(0, 5)}–{s.ends.slice(0, 5)}{mgr && <form action={ops.removeShift}><input type="hidden" name="week" value={wk} /><input type="hidden" name="id" value={s.id} /><button aria-label={`Remove ${e.full_name}'s shift on ${d}`} className="px-1 text-danger">×</button></form>}</span>)}</td>)}</tr>)}</Table>
    {mgr && <form action={ops.addShift} className="card mt-4 flex flex-wrap items-end gap-2 p-4"><input type="hidden" name="week" value={wk} /><label className="text-sm">Employee<select name="employee" className="input mt-1">{(es ?? []).map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></label><label className="text-sm">Day<select name="day" className="input mt-1">{days.map((d) => <option key={d}>{d}</option>)}</select></label><label className="text-sm">Starts<input name="starts" type="time" required defaultValue="09:00" className="input mt-1" /></label><label className="text-sm">Ends<input name="ends" type="time" required defaultValue="18:00" className="input mt-1" /></label><SubmitButton>Add shift</SubmitButton></form>}</>);
}
