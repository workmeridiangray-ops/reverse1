import { withSystem } from "@/lib/db";
import { requirePlatform } from "@/lib/auth/session";
import { PageHead, Badge, Empty } from "@/components/ui";
import { StatusButton } from "@/components/StatusButton";
import { resolveDeletionFailureAction } from "../actions";
export default async function Storage() {
  const c = await requirePlatform("tech", "support");
  const d = await withSystem(async (db) => ({
    // sizes only: file contents are never shown
    usage: (await db.query("select t.id, t.name, coalesce(sum(f.size_bytes),0)::bigint bytes, count(f.id) files, pv.max_storage_mb from tenants t left join files f on f.tenant_id=t.id left join subscriptions s on s.tenant_id=t.id and s.status in ('trialing','active','past_due') left join plan_versions pv on pv.id=s.plan_version_id group by t.id, t.name, pv.max_storage_mb order by bytes desc limit 50")).rows,
    db: (await db.query("select pg_database_size(current_database())::bigint b")).rows[0].b, fails: (await db.query("select d.*, t.name tname from deletion_failures d left join tenants t on t.id=d.tenant_id order by resolved, created_at desc limit 50")).rows }));
  return (<><PageHead title="Storage & deletion failures" sub={`Whole database: ${(Number(d.db) / 1048576).toFixed(1)} MB. File names and contents are not visible here.`} />
    <div className="card flush tablewrap"><table className="stack-sm"><thead><tr><th>Company</th><th className="num">Files</th><th className="num">Used</th><th className="num">Plan limit</th></tr></thead><tbody>{d.usage.map((u: any) => <tr key={u.id}><td data-label="Company">{u.name}</td><td data-label="Files" className="num">{u.files}</td><td data-label="Used" className="num">{(Number(u.bytes) / 1048576).toFixed(2)} MB {u.max_storage_mb && Number(u.bytes) > u.max_storage_mb * 1048576 * 0.9 && <Badge status="warn" label="near limit" />}</td><td data-label="Limit" className="num">{u.max_storage_mb ?? "—"} MB</td></tr>)}</tbody></table></div>
    <div className="card"><h2>Deletion failures</h2>{d.fails.length === 0 ? <Empty title="None recorded" /> : d.fails.map((f: any) => <p key={f.id}>{f.tname ?? "—"} · {f.object} · {f.error} {f.resolved ? <Badge status="done" label="resolved" /> : ["owner", "tech"].includes(c.user.platformRole!) && <StatusButton className="btn sm" action={resolveDeletionFailureAction.bind(null, f.id)} label="Mark resolved" />}</p>)}</div></>);
}
