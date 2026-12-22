import { plat } from "@/lib/server/db";
import { requirePlatform } from "@/lib/server/auth";
import { Page, Card, DataTable, Badge, Field, Hidden, Note, dt } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { replyTicket, enterSupportView } from "../actions";
export const metadata = { title: "Support" };
const state = (s: any) => s.status === "approved" && new Date(s.expires_at) <= new Date() ? "expired" : s.status;
export default async function P({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requirePlatform("support"); const sp = await searchParams;
  const acc = (await plat("select s.*, c.name company from support_access s join companies c on c.id=s.company_id where s.requested_by=$1 order by s.created_at desc limit 20", [me.user.id])).rows;
  const t = (await plat("select t.*, c.name company, u.email from support_tickets t left join companies c on c.id=t.company_id join users u on u.id=t.user_id order by (t.status='resolved'), t.created_at desc limit 50")).rows;
  const leads = (await plat("select * from leads order by created_at desc limit 50")).rows;
  return <Page title="Support queue & leads">
    {sp.ended && <Note tone="warn">Your access to that workspace has ended. Send a new request if you still need it.</Note>}
    <Card title="My workspace access" className="mb-4">{acc.length === 0 ? <p className="text-sm">No requests yet. Ask for access from the Businesses page. The company has to approve it first.</p> : <ul className="divide-y divide-line text-sm">{acc.map((s: any) => <li key={s.id} className="flex flex-wrap items-center gap-2 py-2"><b>{s.company}</b><span className="text-muted">{s.reason}</span><Badge s={state(s)} />{state(s) === "approved" && <><span className="text-muted">until {dt(s.expires_at)}</span><ActionForm action={enterSupportView} submit="Enter workspace (view only)" small className="ml-auto"><Hidden name="id" value={s.id} /></ActionForm></>}</li>)}</ul>}</Card>
    <div className="space-y-3">{t.length === 0 ? <Card><p className="text-sm">No tickets.</p></Card> : t.map((x: any) => <Card key={x.id} title={x.subject} actions={<Badge s={x.status} />}><p className="text-xs text-muted">{x.company} · {x.email} · {dt(x.created_at)}</p><p className="mt-1 text-sm">{x.body}</p>
      {x.reply ? <p className="mt-2 rounded bg-sunken p-2 text-sm">Reply: {x.reply}</p> : <ActionForm action={replyTicket} submit="Send reply" small className="mt-3"><Hidden name="id" value={x.id} /><Field label="Reply" name="reply" type="textarea" required /></ActionForm>}</Card>)}</div>
    <h2 className="mb-2 mt-6 font-semibold">Demo, contact & trial requests</h2>
    <DataTable rows={leads} empty="None." cols={[{ h: "When", r: (r: any) => dt(r.created_at) }, { h: "Type", r: (r: any) => r.kind }, { h: "Name", r: (r: any) => r.name }, { h: "Email", r: (r: any) => r.email }, { h: "Company", r: (r: any) => r.company ?? "—", hideSm: true }, { h: "Message", r: (r: any) => r.message ?? "—", hideSm: true }]} /></Page>;
}
