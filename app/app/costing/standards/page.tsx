import { requireCompany } from "@/lib/server/auth";
import { rd } from "@/lib/server/read";
import { Page, Card, DataTable, A, Badge, Field, Grid, dt } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { createCostVersion } from "../../actions3";
import { formatINR } from "@/lib/domain/money";
import { can } from "@/lib/server/perms";
export const metadata = { title: "Standard costs" };
export default async function P() {
  const a = await requireCompany("cost.read");
  const rows = await rd(a, async (c) => (await c.query("select v.*, (select count(*)::int from cost_version_lines l where l.version_id=v.id) items from cost_versions v order by v.created_at desc limit 50")).rows);
  return <Page title="Standard costs" crumbs={[["Costing", "/app/costing"], ["Standard costs"]]} sub="Calculate a new set of standards, review what changes, then make it the standard. Released jobs keep the standard they started with.">
    <DataTable caption="Cost versions" rows={rows} empty="No versions yet. Items use the standard cost entered on each item." cols={[{ h: "Version", r: (r: any) => <A href={`/app/costing/standards/${r.id}`}>{r.number}</A> }, { h: "Name", r: (r: any) => r.name }, { h: "Items", r: (r: any) => r.items, num: true, hideSm: true }, { h: "Status", r: (r: any) => <Badge s={r.status === "superseded" || r.status === "discarded" ? "obsolete" : r.status} label={r.status} /> }, { h: "Activated", r: (r: any) => dt(r.activated_at), hideSm: true }, { h: "Stock revaluation", r: (r: any) => (r.revaluation_paise == null ? "—" : formatINR(r.revaluation_paise)), num: true }]} />
    {can(a.membership.role, "cost.adjust") && <Card title="New draft" className="mt-6"><ActionForm action={createCostVersion} submit="Calculate draft"><Grid><Field label="Name" name="name" required placeholder="FY 2027 standards" /><Field label="Bought-item costs from" name="basis" required defaultValue="standard" options={[{ value: "standard", label: "Current standard cost" }, { value: "average", label: "Average of actual receipts" }]} /></Grid></ActionForm></Card>}</Page>;
}
