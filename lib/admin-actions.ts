"use server";
import { z } from "zod"; import { platformAction, zs } from "./action"; import { platformAudit } from "./audit"; import { UserError } from "./errors";
export const setTenantStatus = platformAction({ roles: ["owner", "support", "billing"], schema: z.object({ id: zs.uuid, to: z.enum(["suspend", "reactivate"]), reason: zs.reason }), handler: async ({ a, tx, input }) => {
  const t = await tx.maybe<{ status: string }>("select status from tenants where id=$1", [input.id]); if (!t) throw new UserError("Workspace not found.");
  if (input.to === "suspend") await tx.exec("update tenants set status='suspended', suspended_reason=$2 where id=$1 and status<>'closed'", [input.id, input.reason]);
  else await tx.exec("update tenants set status = case when exists (select 1 from subscriptions s where s.tenant_id=tenants.id and s.status='active') then 'active' else 'trial' end, suspended_reason=null where id=$1 and status='suspended'", [input.id]);
  await tx.exec("update sessions set revoked_at=now(), revoked_reason='workspace suspended' where tenant_id=$1 and $2='suspend' and revoked_at is null", [input.id, input.to]);
  await platformAudit(tx, { userId: a.user.id, name: a.user.fullName }, `tenant.${input.to}`, { tenantId: input.id, entity: "tenant", entityId: input.id, reason: input.reason }); return { message: input.to === "suspend" ? "Workspace suspended (read-only) and sessions ended." : "Workspace reactivated." }; } });
/** Safe retry: only failed/dead jobs are re-queued, attempts reset; the handler's own idempotency prevents double effects. */
export const retryJob = platformAction({ roles: ["owner", "tech"], schema: z.object({ id: zs.uuid }), handler: async ({ a, tx, input }) => {
  const n = await tx.exec("update jobs set status='queued', attempts=0, run_at=now(), last_error=null where id=$1 and status in ('failed','dead')", [input.id]); if (!n) throw new UserError("That job is not in a failed state.");
  await platformAudit(tx, { userId: a.user.id, name: a.user.fullName }, "job.retried", { entity: "job", entityId: input.id }); return { message: "Job re-queued." }; } });
export const setLeadStatus = platformAction({ roles: ["owner", "support"], schema: z.object({ id: zs.uuid, status: z.enum(["new", "contacted", "closed"]) }), handler: async ({ tx, input }) => { await tx.exec("update leads set status=$2 where id=$1", [input.id, input.status]); return { message: "Updated." }; } });
