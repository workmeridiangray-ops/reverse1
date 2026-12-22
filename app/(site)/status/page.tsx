import { Page, Badge, Note, dt } from "@/components/ui";
import { incidents } from "@/lib/server/platform";
export const metadata = { title: "Service status" };
export const dynamic = "force-dynamic";
export default async function P() {
  const rows = await incidents({ publicOnly: true }); const open = rows.filter((r) => r.status !== "resolved");
  return <div className="mx-auto max-w-3xl"><Page title="Service status">
    {open.length ? <Note tone="danger">{open.length === 1 ? "There is an open incident." : `There are ${open.length} open incidents.`}</Note> : <Note tone="ok">No open incidents.</Note>}
    <div className="space-y-3">{rows.map((i) => <article key={i.id} className="card p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{i.title}</h2><Badge s={i.status === "resolved" ? "done" : "open"} label={i.status} /></div><p className="text-xs text-muted">{i.severity} · affects {i.affected} · started {dt(i.started_at)}</p>
      <ol className="mt-3 space-y-2 text-sm">{i.updates.map((u, n) => <li key={n}><span className="text-muted">{dt(u.at)} · {u.status}</span><br />{u.body}</li>)}</ol></article>)}</div>
    <p className="mt-4 text-sm text-muted">Resolved incidents stay listed for 30 days. Times are shown in the server’s time zone.</p></Page></div>;
}
