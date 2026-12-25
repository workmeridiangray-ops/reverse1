"use server";
import { z } from "zod";
import { tenantAction, expectOne } from "./action";
import { ConflictError, NotFoundError, UserError } from "./errors";
import { RESOURCE_BY_KEY } from "./resources";
import { checkEditable, schemaFor } from "./resource-ops";
import { assertWithin } from "./tenants";
import type { ActionCtx } from "./action";
const pick = (key: string) => { const r = RESOURCE_BY_KEY[key]; if (!r) throw new NotFoundError(); return r; };
const RES = z.object({ _res: z.string(), _id: z.string().uuid().optional(), _version: z.coerce.number().int().optional() }).passthrough();
const authz = (c: ActionCtx<unknown>, perms: string[]) => { if (!perms.some((p) => c.a.membership.permissions.includes(p))) throw new UserError("You do not have permission to do this.", undefined, "forbidden"); };
function values(res: ReturnType<typeof pick>, input: Record<string, unknown>, editing: boolean) {
  const p = schemaFor(res, editing).safeParse(input);
  if (!p.success) { const fields: Record<string, string> = {}; for (const i of p.error.issues) fields[i.path.join(".")] ??= i.message === "Required" ? "This field is required." : i.message; throw new UserError("Please fix the highlighted fields.", fields); }
  return p.data as Record<string, unknown>;
}
export const saveResource = tenantAction({ schema: RES, handler: async (c) => {
  const res = pick(c.input._res); authz(c, res.write); const editing = !!c.input._id; const v = values(res, c.input, editing); const tx = c.tx; let existing: Record<string, unknown> | null = null;
  if (editing) { existing = await tx.maybe<Record<string, unknown>>(`select * from ${res.table} where id=$1 for update`, [c.input._id]); if (!existing) throw new NotFoundError(); checkEditable(res, existing);
    if ("version" in existing && c.input._version !== undefined && Number(existing.version) !== Number(c.input._version) && res.table !== "regulations") throw new ConflictError(); }
  if (!editing && res.limit) await assertWithin(tx, c.a.workspace.id, res.limit);
  await res.validate?.({ ...(existing ?? {}), ...v }, tx, existing); const names = Object.keys(v);
  if (!editing) { const row = await tx.one<{ id: string }>(`insert into ${res.table}(tenant_id, ${names.join(", ")}) values ($1, ${names.map((_, i) => `$${i + 2}`).join(", ")}) returning id`, [c.a.workspace.id, ...names.map((n) => v[n])]); await c.audit(`${res.key}.created`, res.table, row.id, v); return { redirect: `/app/r/${res.key}` }; }
  if (names.length) expectOne(await tx.exec(`update ${res.table} set ${names.map((nm, i) => `${nm}=$${i + 2}`).join(", ")} where id=$1`, [c.input._id, ...names.map((nm) => v[nm])]));
  await c.audit(`${res.key}.updated`, res.table, c.input._id, v); return { redirect: `/app/r/${res.key}` };
} });
export const toggleResource = tenantAction({ schema: z.object({ _res: z.string(), _id: z.string().uuid(), to: z.enum(["true", "false"]) }), handler: async (c) => {
  const res = pick(c.input._res); authz(c, res.write); if (!res.archive) throw new UserError("This record type cannot be deactivated.");
  expectOne(await c.tx.exec(`update ${res.table} set ${res.archive}=$2 where id=$1`, [c.input._id, c.input.to === "true"])); await c.audit(`${res.key}.${c.input.to === "true" ? "reactivated" : "deactivated"}`, res.table, c.input._id); return { redirect: `/app/r/${res.key}` };
} });
export const deleteResource = tenantAction({ schema: z.object({ _res: z.string(), _id: z.string().uuid() }), handler: async (c) => {
  const res = pick(c.input._res); authz(c, res.write); const row = await c.tx.maybe<Record<string, unknown>>(`select * from ${res.table} where id=$1`, [c.input._id]); if (!row) throw new NotFoundError(); checkEditable(res, row);
  await c.tx.exec(`delete from ${res.table} where id=$1`, [c.input._id]); await c.audit(`${res.key}.deleted`, res.table, c.input._id, row); return { redirect: `/app/r/${res.key}` };
} });
