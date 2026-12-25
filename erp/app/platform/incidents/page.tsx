import { withSystem } from "@/lib/db";
import { requirePlatform } from "@/lib/auth/session";
import { PageHead, Badge } from "@/components/ui";
import { ActionForm, Field } from "@/components/ActionForm";
import { openIncidentAction, updateIncidentAction } from "../actions";
export default async function Incidents() {
  await requirePlatform("tech", "support");
  const rows = await withSystem(async (db) => (await db.query("select i.*, u.name owner from incidents i left join users u on u.id=i.owner_user_id order by (i.status='resolved'), i.created_at desc limit 50")).rows);
  return (<><PageHead title="Incidents" sub="Each incident has a named owner and a status trail; updates are audited." />
    <div className="card"><h2>Open an incident</h2><ActionForm action={openIncidentAction} submit="Open incident" resetOnSuccess><div className="grid g3"><Field name="title" label="What is wrong?" required /><Field name="severity" label="Severity" type="select"><option value="minor">Minor</option><option value="major">Major</option><option value="critical">Critical</option></Field><Field name="note" label="Details" /></div></ActionForm></div>
    {rows.map((i: any) => <div className="card" key={i.id}><div className="row between"><h3>{i.title}</h3><span><Badge status={i.severity === "critical" ? "failed" : i.severity === "major" ? "pending" : "draft"} label={i.severity} /> <Badge status={i.status === "resolved" ? "done" : "pending"} label={i.status} /></span></div>
      <p className="muted small">Owner {i.owner ?? "—"} · opened {new Date(i.created_at).toLocaleString("en-IN")}{i.resolved_at && ` · resolved ${new Date(i.resolved_at).toLocaleString("en-IN")}`}</p>{i.update_note && <p>{i.update_note}</p>}
      {i.status !== "resolved" && <details><summary className="btn sm">Update</summary><ActionForm action={updateIncidentAction.bind(null, i.id)} submit="Post update"><div className="grid g2"><Field name="status" label="Status" type="select" defaultValue={i.status}><option value="investigating">Investigating</option><option value="identified">Identified</option><option value="monitoring">Monitoring</option><option value="resolved">Resolved</option></Field><Field name="note" label="Update" /></div></ActionForm></details>}</div>)}</>);
}
