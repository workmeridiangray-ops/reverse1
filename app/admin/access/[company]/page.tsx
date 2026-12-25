import { notFound } from "next/navigation";
import { requirePlatform } from "@/lib/server/auth";
import { plat, tx } from "@/lib/server/db";
import { auditPlat } from "@/lib/server/audit";
import { Page, Card, DataTable, Badge, Note, Stat, dt, fmt } from "@/components/ui";
export const dynamic = "force-dynamic";
/** Read-only support view. Needs an owner-approved, unexpired access grant for THIS staff member; every view is logged; documents and money are never shown. */
export default async function P({ params }: { params: Promise<{ company: string }> }) {
  const a = await requirePlatform("support"); const { company } = await params; if (!/^[0-9a-f-]{36}$/.test(company)) notFound();
  const g = (await plat("select * from support_access where company_id=$1 and requested_by=$2 and status='approved' and expires_at > now() order by expires_at desc limit 1", [company, a.user.id])).rows[0];
  const co = (await plat("select name, status from companies where id=$1", [company])).rows[0]; if (!co) notFound();
  if (!g) return <Page title={co.name} sub="Support view"><Note tone="danger">No active access grant. Ask for access on the Businesses page; the company owner must approve it, and it expires automatically.</Note></Page>;
  await plat("insert into support_views(access_id,staff_id,path) values ($1,$2,$3)", [g.id, a.user.id, "/admin/access/" + company]);
  await auditPlat({ userId: a.user.id, companyId: company }, "platform.support_view", "company", company, { grant: g.id });
  const d = await tx(async (c) => {
    const n = async (t: string) => Number((await c.query(`select count(*) n from ${t}`)).rows[0].n);
    return { items: await n("items"), openSO: await n("sales_orders where status='confirmed'"), openWO: await n("work_orders where status in ('released','in_progress')"), pendingQC: await n("inspections where status='pending'"), movements: await n("stock_movements"),
      jobs: (await c.query("select w.number, w.status, w.due_date from work_orders w where w.status in ('released','in_progress','planned') order by w.due_date limit 15")).rows };
  }, { companyId: company });
  const members = (await plat("select u.email, m.role, m.active from memberships m join users u on u.id=m.user_id where m.company_id=$1 order by u.email", [company])).rows;
  const audit = (await plat("select at, actor_label, action from audit_log where company_id=$1 order by at desc limit 15", [company])).rows;
  return <Page title={`${co.name} — support view`} sub={`Read-only. Access granted until ${dt(g.expires_at)}. This view is logged. Documents, prices and costs are not shown.`} actions={<Badge s={co.status} />}>
    <div className="grid gap-3 sm:grid-cols-5"><Stat label="Items" value={d.items} /><Stat label="Open orders" value={d.openSO} /><Stat label="Open jobs" value={d.openWO} /><Stat label="Pending inspections" value={d.pendingQC} /><Stat label="Stock movements" value={fmt(d.movements, 0)} /></div>
    <div className="mt-4 grid gap-4 lg:grid-cols-2"><Card title="Open jobs"><DataTable rows={d.jobs} empty="None." cols={[{ h: "Job", r: (r: any) => r.number }, { h: "Status", r: (r: any) => <Badge s={r.status} /> }, { h: "Due", r: (r: any) => String(r.due_date) }]} /></Card>
      <Card title="Members"><DataTable rows={members} cols={[{ h: "Email", r: (r: any) => r.email }, { h: "Role", r: (r: any) => r.role }, { h: "Active", r: (r: any) => (r.active ? "yes" : "no") }]} /></Card>
      <Card title="Recent audit events" className="lg:col-span-2"><DataTable rows={audit} cols={[{ h: "When", r: (r: any) => dt(r.at) }, { h: "Who", r: (r: any) => r.actor_label ?? "system" }, { h: "Action", r: (r: any) => r.action }]} /></Card></div></Page>;
}
