import { requirePlatform } from "@/lib/server/auth";
import { incidents, INCIDENT_STATUS, SEVERITY } from "@/lib/server/platform";
import { Page, Card, Badge, Field, Grid, Hidden, dt } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { openIncidentAction, updateIncidentAction } from "../actions";
export const metadata = { title: "Incidents" };
const o = (xs: readonly string[]) => xs.map((x) => ({ value: x, label: x }));
export default async function P() {
  await requirePlatform("techops", "support"); const rows = await incidents({ publicOnly: false });
  return <Page title="Incidents" sub="Public incidents appear on the status page and as a banner in every workspace. Do not name customers in a public update.">
    <div className="space-y-3">{rows.length === 0 ? <Card><p className="text-sm">No incidents recorded.</p></Card> : rows.map((i) => <Card key={i.id} title={`#${i.number} ${i.title}`} actions={<><Badge s={i.severity === "minor" ? "pending" : "failed"} label={i.severity} /><Badge s={i.status === "resolved" ? "done" : "open"} label={i.status} /><Badge s={i.public ? "active" : "neutral"} label={i.public ? "public" : "internal"} /></>}>
      <p className="text-sm text-muted">Affects {i.affected} · started {dt(i.started_at)}{i.resolved_at ? ` · resolved ${dt(i.resolved_at)}` : ""}</p>
      <ol className="mt-3 space-y-1 text-sm">{i.updates.map((u, n) => <li key={n}><span className="text-muted">{dt(u.at)} · {u.status}:</span> {u.body}</li>)}</ol>
      <details className="mt-3" open={i.status !== "resolved"}><summary className="cursor-pointer text-sm text-brand">Post an update</summary><ActionForm key={i.updates.length} action={updateIncidentAction} submit="Post update" small className="mt-2"><Hidden name="id" value={i.id} /><Grid><Field label="Status" name="status" required options={o(INCIDENT_STATUS)} defaultValue={i.status} /><label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" name="public" defaultChecked={i.public} className="h-4 w-4" /> Show publicly</label><Field label="What changed" name="body" type="textarea" required className="sm:col-span-2" /></Grid></ActionForm></details></Card>)}</div>
    <Card title="Open an incident" className="mt-6"><ActionForm action={openIncidentAction} submit="Open incident" resetOnOk><Grid><Field label="Title" name="title" required placeholder="Payment confirmations are delayed" /><Field label="Severity" name="severity" required options={o(SEVERITY)} /><Field label="What is affected" name="affected" required placeholder="Payments" /><label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" name="public" className="h-4 w-4" /> Show publicly</label><Field label="What we know so far" name="body" type="textarea" required className="sm:col-span-2" /></Grid></ActionForm></Card></Page>;
}
