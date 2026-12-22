import "server-only";
import { plat, tx, UserError } from "./db";
import { audit } from "./audit";
import { usageOf } from "./billing";

// ---------- per-company limit overrides ----------
export type LimitKind = "users" | "plants" | "items";
export const LIMIT_KINDS: LimitKind[] = ["users", "plants", "items"];
export async function setLimitOverride(uid: string, a: { companyId: string; kind: LimitKind; max: number; reason: string; expires?: string }) {
  if (!LIMIT_KINDS.includes(a.kind)) throw new UserError("Choose which limit to change.");
  if (!Number.isInteger(a.max) || a.max < 0 || a.max > 10_000_000) throw new UserError("The limit must be a whole number, zero or more.");
  if (!a.reason.trim()) throw new UserError("A reason is required.");
  let until: Date | null = null;
  if (a.expires) { until = new Date(a.expires + "T23:59:59+05:30"); if (Number.isNaN(until.getTime()) || until < new Date()) throw new UserError("The end date must be today or later."); }
  await tx(async (c) => {
    if (!(await c.query("select 1 from companies where id=$1 for update", [a.companyId])).rowCount) throw new UserError("Company not found.", "notfound");
    await c.query("update company_limit_overrides set revoked_at=now(), revoked_by=$3 where company_id=$1 and kind=$2 and revoked_at is null", [a.companyId, a.kind, uid]);
    await c.query("insert into company_limit_overrides(company_id,kind,max_value,reason,expires_at,created_by) values ($1,$2,$3,$4,$5,$6)", [a.companyId, a.kind, a.max, a.reason.trim(), until, uid]);
    await audit(c, { userId: uid, companyId: a.companyId }, "platform.limit_override", "company", a.companyId, { kind: a.kind, max: a.max, until }, a.reason);
  });
  const using = (await usageOf(a.companyId))[a.kind]; return { using, below: using > a.max };
}
export async function removeLimitOverride(uid: string, id: string) {
  await tx(async (c) => {
    const r = (await c.query("update company_limit_overrides set revoked_at=now(), revoked_by=$2 where id=$1 and revoked_at is null returning company_id, kind", [id, uid])).rows[0];
    if (!r) throw new UserError("That override was already removed.", "conflict");
    await audit(c, { userId: uid, companyId: r.company_id }, "platform.limit_override_removed", "company", r.company_id, { kind: r.kind });
  });
}
// ---------- incidents ----------
export const INCIDENT_STATUS = ["investigating", "identified", "monitoring", "resolved"] as const; export type IncidentStatus = (typeof INCIDENT_STATUS)[number];
export const SEVERITY = ["minor", "major", "critical"] as const; export type Severity = (typeof SEVERITY)[number];
export async function openIncident(uid: string, a: { title: string; severity: Severity; affected: string; body: string; public: boolean }) {
  if (a.title.trim().length < 5) throw new UserError("Give the incident a short, clear title.");
  if (!SEVERITY.includes(a.severity)) throw new UserError("Choose a severity.");
  if (!a.affected.trim() || !a.body.trim()) throw new UserError("Say what is affected and what you know so far.");
  return tx(async (c) => {
    const i = (await c.query("insert into platform_incidents(title,severity,affected,public,created_by) values ($1,$2,$3,$4,$5) returning id, number", [a.title.trim(), a.severity, a.affected.trim(), a.public, uid])).rows[0];
    await c.query("insert into incident_updates(incident_id,status,body,by_user) values ($1,'investigating',$2,$3)", [i.id, a.body.trim(), uid]);
    await audit(c, { userId: uid }, "platform.incident_opened", "platform_incident", i.id, { severity: a.severity, public: a.public }); return { id: i.id as string, number: Number(i.number) };
  });
}
/** Add an update. Posting a non-resolved status on a resolved incident reopens it. */
export async function updateIncident(uid: string, id: string, status: IncidentStatus, body: string, isPublic: boolean) {
  if (!INCIDENT_STATUS.includes(status)) throw new UserError("Choose a status."); if (!body.trim()) throw new UserError("Write what changed.");
  await tx(async (c) => {
    const r = await c.query("update platform_incidents set status=$2, public=$3, resolved_at=case when $2='resolved' then coalesce(resolved_at, now()) end where id=$1 returning id", [id, status, isPublic]);
    if (!r.rowCount) throw new UserError("Incident not found.", "notfound");
    await c.query("insert into incident_updates(incident_id,status,body,by_user) values ($1,$2,$3,$4)", [id, status, body.trim(), uid]);
    await audit(c, { userId: uid }, "platform.incident_updated", "platform_incident", id, { status, public: isPublic });
  });
}
export type Incident = { id: string; number: number; title: string; severity: Severity; status: IncidentStatus; affected: string; public: boolean; started_at: Date; resolved_at: Date | null; updates: { status: IncidentStatus; body: string; at: string }[] };
/** Public view: only incidents marked public, open ones plus the last 30 days, and never who wrote an update. */
export async function incidents(o: { publicOnly: boolean }): Promise<Incident[]> {
  return (await plat(`select i.id, i.number, i.title, i.severity, i.status, i.affected, i.public, i.started_at, i.resolved_at,
      (select coalesce(jsonb_agg(jsonb_build_object('status', u.status, 'body', u.body, 'at', u.at) order by u.at desc), '[]') from incident_updates u where u.incident_id=i.id) updates
    from platform_incidents i where ${o.publicOnly ? "i.public and (i.resolved_at is null or i.resolved_at > now() - interval '30 days')" : "true"} order by (i.resolved_at is null) desc, i.started_at desc limit 50`)).rows;
}
export async function activePublicIncident() {
  return (await plat("select title, severity from platform_incidents where public and resolved_at is null order by array_position(array['critical','major','minor'], severity), started_at desc limit 1")).rows[0] as { title: string; severity: Severity } | undefined;
}
