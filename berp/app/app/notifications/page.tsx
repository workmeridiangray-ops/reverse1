import type { Metadata } from "next";
import Link from "next/link";
import { requireCtx } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Empty, Flash, PageHeader } from "@/components/ui/kit";
import { Pager, PAGE, pageOf, rangeOf } from "@/components/ui/more";
import { readNotifications } from "../shared-actions";
export const metadata: Metadata = { title: "Notifications" };
export default async function Notifications({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; page?: string }> }) {
  const q = await searchParams; await requireCtx(); const sb = await createClient(), n = pageOf(q.page);
  const { data } = await sb.from("notifications").select("id,title,link,read_at,created_at").order("created_at", { ascending: false }).range(...rangeOf(n));
  return (
    <><PageHeader title="Notifications" actions={data?.some((x: any) => !x.read_at) && <form action={readNotifications}><button className="btn">Mark all as read</button></form>} /><Flash ok={q.ok} error={q.error} />
      {data?.length ? <ul className="card divide-y divide-line">{data.slice(0, PAGE).map((x: any) => <li key={x.id} className="flex items-center justify-between gap-3 p-4"><span><Link className={`text-brand underline ${x.read_at ? "" : "font-semibold"}`} href={x.link}>{x.title}</Link><span className="block text-xs text-muted">{String(x.created_at).slice(0, 16).replace("T", " ")}</span></span>{!x.read_at && <form action={readNotifications}><input type="hidden" name="id" value={x.id} /><button className="btn" aria-label={`Mark read: ${x.title}`}>Mark read</button></form>}</li>)}</ul> : <Empty title="Nothing new" hint="Approvals, tasks and leave decisions appear here. Choose what you get under your profile." />}
      <Pager page={n} more={(data?.length ?? 0) > PAGE} path="/app/notifications" /></>
  );
}
