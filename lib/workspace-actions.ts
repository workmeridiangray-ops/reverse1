"use server";
import { z } from "zod"; import { tenantAction, zs } from "./action"; import { UserError } from "./errors"; import { env } from "./env"; import { isUsableBrand, MIN_BRAND_CONTRAST } from "./design/brand"; import { loadSample, removeSample } from "./sample"; import { notifyUser } from "./notify";
export const saveBranding = tenantAction({ perm: ["workspace.manage"], schema: z.object({ brand_color: z.string().trim().max(7).optional() }), handler: async ({ a, tx, input, audit }) => {
  const c = (input.brand_color ?? "").toUpperCase();
  if (c && !isUsableBrand(c)) throw new UserError(`Choose a darker colour (white text on it needs a contrast of at least ${MIN_BRAND_CONTRAST}:1) in the form #RRGGBB.`, { brand_color: "Too light or not a valid #RRGGBB colour." });
  await tx.exec("update tenants set brand_color=$2 where id=$1", [a.workspace.id, c || null]); await audit("workspace.branding_changed", "tenant", a.workspace.id, { brand_color: c || null }); return { message: c ? "Brand colour saved. It applies in light mode for everyone in this workspace." : "Brand colour cleared." }; } });
export const loadSampleData = tenantAction({ perm: ["workspace.manage"], schema: z.object({}), handler: async ({ a, tx, audit }) => {
  if (env.isProd) throw new UserError("Sample data cannot be loaded in a production deployment.");
  if ((await tx.one<{ n: number }>("select count(*)::int n from students")).n > 0) throw new UserError("Sample data can only be loaded before any student exists.");
  if (await tx.maybe("select 1 from campuses where code like 'SMP-%'")) throw new UserError("Sample data is already loaded.");
  await loadSample(tx, a.workspace.id); await audit("workspace.sample_loaded", "tenant", a.workspace.id); return { message: "Sample structure loaded (campus, department, programme, batch, term, two courses, a room). All rows are coded SMP-." }; } });
export const removeSampleData = tenantAction({ perm: ["workspace.manage"], schema: z.object({}), handler: async ({ a, tx, audit }) => {
  try { await removeSample(tx, a.workspace.id); } catch (e) { if ((e as { code?: string }).code === "23503") throw new UserError("Sample data is now in use (for example by a section or student), so it was kept. Remove what uses it first."); throw e; }
  await audit("workspace.sample_removed", "tenant", a.workspace.id); return { message: "Sample data removed." }; } });
/** Closing ends access for everyone and starts a 30-day retention window; platform staff can reopen within it, and physical deletion afterwards is a separate, audited operator step. */
export const requestClosure = tenantAction({ perm: ["workspace.manage", "billing.manage"], schema: z.object({ confirm_name: zs.str(120), reason: zs.reason, exported: z.literal("on", { errorMap: () => ({ message: "Confirm that you downloaded the data export." }) }) }), handler: async ({ a, tx, input, audit }) => {
  if (!a.membership.permissions.includes("roles.manage")) throw new UserError("Only an owner can close the workspace.");
  if (input.confirm_name !== a.workspace.name) throw new UserError("Type the workspace name exactly to confirm.", { confirm_name: "Does not match." });
  const e = await tx.maybe("select 1 from audit_log where action='workspace.exported' and actor_id=$1 and at > now() - interval '1 day' limit 1", [a.user.id]); if (!e) throw new UserError("Download the full data export first (it is recorded), then close the workspace.", { exported: "No export in the last 24 hours." });
  await tx.exec("update tenants set status='closed', closed_at=now(), closure_reason=$2, closed_by=$3, purge_after=now() + interval '30 days' where id=$1", [a.workspace.id, input.reason, a.user.id]);
  await tx.exec("update subscriptions set status='cancelled' where tenant_id=$1 and status not in ('cancelled')", [a.workspace.id]).catch(() => 0);
  await audit("workspace.closed", "tenant", a.workspace.id, { purge_after_days: 30 }, input.reason); await notifyUser(tx, a.workspace.id, a.user.id, "Workspace closed", "Data is retained for 30 days; contact support to reopen.");
  return { redirect: "/workspaces?reason=closed" }; } });
export const saveView = tenantAction({ perm: [], schema: z.object({ page: z.enum(["students", "admissions", "fees"]), name: zs.str(60), query: z.string().max(500).regex(/^[\w=&%.+\-:,]*$/, "Unsupported characters in filter.") }), handler: async ({ a, tx, input }) => {
  if ((await tx.one<{ n: number }>("select count(*)::int n from saved_views where user_id=$1 and page=$2", [a.user.id, input.page])).n >= 20) throw new UserError("You can save up to 20 views per list. Delete one first.");
  await tx.exec("insert into saved_views(tenant_id, user_id, page, name, query) values ($1,$2,$3,$4,$5) on conflict (tenant_id, user_id, page, name) do update set query=excluded.query", [a.workspace.id, a.user.id, input.page, input.name, input.query]); return { message: `View “${input.name}” saved.` }; } });
export const deleteView = tenantAction({ perm: [], schema: z.object({ id: zs.uuid }), handler: async ({ a, tx, input }) => { await tx.exec("delete from saved_views where id=$1 and user_id=$2", [input.id, a.user.id]); return { message: "View deleted." }; } });
export const bulkNotifyStudents = tenantAction({ perm: ["students.write"], schema: z.object({ title: zs.str(120), body: zs.str(1000) }), handler: async ({ a, tx, input, fd, audit }) => {
  const ids = [...new Set(fd.getAll("ids").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)))]; if (!ids.length) throw new UserError("Select at least one student."); if (ids.length > 200) throw new UserError("Select at most 200 students at a time.");
  const u = await tx.q<{ user_id: string }>("select distinct m.user_id from memberships m where m.student_id = any($1::uuid[]) and m.status='active'", [ids]);
  for (const r of u) await notifyUser(tx, a.workspace.id, r.user_id, input.title, input.body, "/app/portal");
  await audit("students.bulk_notified", "student", undefined, { selected: ids.length, reached: u.length }); return { message: `${u.length} of ${ids.length} selected student(s) have a portal account and were notified${u.length < ids.length ? "; the rest have no account yet" : ""}.` }; } });
export const bulkReviewApplications = tenantAction({ perm: ["admissions.write"], schema: z.object({}), handler: async ({ tx, fd, audit }) => {
  const ids = [...new Set(fd.getAll("ids").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)))]; if (!ids.length) throw new UserError("Select at least one application."); if (ids.length > 200) throw new UserError("Select at most 200 applications at a time.");
  const n = await tx.exec("update applications set status='under_review' where id = any($1::uuid[]) and status='submitted'", [ids]); await audit("applications.bulk_under_review", "application", undefined, { selected: ids.length, changed: n });
  return { message: `${n} application(s) moved to under review${n < ids.length ? `; ${ids.length - n} were skipped because they are no longer in “submitted”` : ""}. Rejections, shortlists and offers still need individual decisions.` }; } });
