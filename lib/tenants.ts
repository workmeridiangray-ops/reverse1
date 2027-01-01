import { acrossCampuses, enterTenant, type Tx } from "./db";
import { ROLE_TEMPLATES } from "./perm";
export const TRIAL_DAYS = 14;
export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "institution";
export async function seedRoles(tx: Tx, tenantId: string) { for (const r of ROLE_TEMPLATES) await tx.exec(`insert into roles(tenant_id, key, name, description, permissions, is_system) values ($1,$2,$3,$4,$5,true) on conflict (tenant_id, key) do nothing`, [tenantId, r.key, r.name, r.description, r.permissions]); }
/** Tenant + default roles + owner membership + trial subscription. Run in system mode. */
export async function createTenant(tx: Tx, o: { name: string; ownerUserId: string; planCode?: string }) {
  let slug = slugify(o.name);
  for (let i = 0; i < 20; i++) { if (!(await tx.maybe("select 1 from tenants where slug=$1", [slug]))) break; slug = `${slugify(o.name).slice(0, 34)}-${Math.random().toString(36).slice(2, 6)}`; }
  const t = await tx.one<{ id: string }>("insert into tenants(slug, name, created_by) values ($1,$2,$3) returning id", [slug, o.name, o.ownerUserId]);
  await enterTenant(tx, t.id);
  await seedRoles(tx, t.id);
  const role = await tx.one<{ id: string }>("select id from roles where tenant_id=$1 and key='owner'", [t.id]);
  await tx.exec("insert into memberships(tenant_id, user_id, role_id) values ($1,$2,$3)", [t.id, o.ownerUserId, role.id]);
  const pv = await tx.maybe<{ id: string }>(`select v.id from plan_versions v join plans p on p.id=v.plan_id where p.code=$1 and v.effective_from <= current_date order by v.effective_from desc, v.version desc limit 1`, [o.planCode ?? "growth"]);
  if (!pv) throw new Error("No plans are configured. Run `npm run db:bootstrap`.");
  await tx.exec(`insert into subscriptions(tenant_id, plan_version_id, interval, status, trial_ends_at) values ($1,$2,'month','trialing',$3)`, [t.id, pv.id, new Date(Date.now() + TRIAL_DAYS * 86_400_000)]);
  await tx.exec(`insert into audit_log(tenant_id, actor_id, action, entity, entity_id) values ($1::uuid,$2,'workspace.created','tenant',$3)`, [t.id, o.ownerUserId, t.id]);
  return { id: t.id, slug };
}
export async function usage(tx: Tx, tenantId: string) {
  const r = await acrossCampuses(tx, () => tx.one<{ students: number; users: number; campuses: number; storage: number }>(`select (select count(*) from students where tenant_id=$1 and status in ('active','deferred'))::int as students, (select count(*) from memberships where tenant_id=$1 and status='active')::int as users, (select count(*) from campuses where tenant_id=$1 and active)::int as campuses, (select coalesce(sum(size_bytes),0) from files where tenant_id=$1 and deleted_at is null)::float as storage`, [tenantId]));
  return { students: r.students, users: r.users, campuses: r.campuses, storage_mb: Math.ceil(r.storage / 1_048_576) };
}
export async function limitsFor(tx: Tx, tenantId: string) {
  const l = await tx.maybe<{ max_students: number; max_users: number; max_campuses: number; max_storage_mb: number }>(`select v.max_students, v.max_users, v.max_campuses, v.max_storage_mb from subscriptions s join plan_versions v on v.id=s.plan_version_id where s.tenant_id=$1 order by s.created_at desc limit 1`, [tenantId]);
  return l ? { students: l.max_students, users: l.max_users, campuses: l.max_campuses, storage_mb: l.max_storage_mb } : { students: 0, users: 0, campuses: 0, storage_mb: 0 };
}
export async function assertWithin(tx: Tx, tenantId: string, resource: "students" | "users" | "campuses", adding = 1) {
  const u = await usage(tx, tenantId), l = await limitsFor(tx, tenantId);
  if (u[resource] + adding > l[resource]) { const { PlanLimitError } = await import("./errors"); throw new PlanLimitError(`Your plan allows ${l[resource].toLocaleString("en-IN")} ${resource} and you already have ${u[resource].toLocaleString("en-IN")}. Upgrade your plan in Billing to add more.`); }
}
