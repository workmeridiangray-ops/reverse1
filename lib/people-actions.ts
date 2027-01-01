"use server";
import { z } from "zod";
import { tenantAction, zs } from "./action";
import { mails, queueEmail } from "./email";
import { randomToken, sha256 } from "./crypto";
import { ConflictError, ForbiddenError, UserError } from "./errors";
import { ALL_PERMS, SENSITIVE_PERMS } from "./perm";
import { assertWithin } from "./tenants";
import type { TenantAuth } from "./auth/session"; import type { Tx } from "./db";
const ownersLeft = async (tx: Tx, excluding: string) => (await tx.one<{ n: number }>("select count(*)::int as n from memberships m join roles r on r.id=m.role_id and r.tenant_id=m.tenant_id where r.key='owner' and m.status='active' and m.id<>$1", [excluding])).n;
interface Role { id: string; name: string; key: string; permissions: string[] }
const roleById = async (tx: Tx, id: string) => { const r = await tx.maybe<Role>("select id, name, key, permissions from roles where id=$1", [id]); if (!r) throw new UserError("Choose a role.", { role_id: "Invalid role." }); return r; };
/** Nobody can hand out, or take away, more power than they have: without "edit roles", a role holding a sensitive permission the actor lacks is off limits. */
function assertMayHandle(a: TenantAuth, role: Role) {
  if (a.membership.permissions.includes("roles.manage")) return; const extra = SENSITIVE_PERMS.filter((p) => role.permissions.includes(p) && !a.membership.permissions.includes(p));
  if (role.key === "owner" || extra.length) throw new ForbiddenError(`The role “${role.name}” has access you do not have yourself. Ask someone who can manage roles.`);
}
/** Where a member works. Heads of department need a department; campus limits hide every other campus's records. */
async function workplace(a: TenantAuth, tx: Tx, fd: FormData, departmentId: string | undefined) {
  const campuses = [...new Set(fd.getAll("campus_ids").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)))]; const own = a.membership.campusIds;
  if (departmentId && !(await tx.maybe("select 1 from departments where id=$1", [departmentId]))) throw new UserError("Choose a department.", { department_id: "Not found." });
  if (campuses.length && (await tx.q("select 1 from campuses where id = any($1::uuid[])", [campuses])).length !== campuses.length) throw new UserError("Choose campuses from the list.");
  if (own.length && (!campuses.length || campuses.some((c) => !own.includes(c)))) throw new UserError("Your own access is limited to certain campuses, so choose from those.");
  return campuses;
}
export const inviteUser = tenantAction({ perm: ["users.manage"], schema: z.object({ email: zs.email, role_id: zs.uuid, department_id: zs.optUuid }).passthrough(), handler: async ({ a, tx, input, fd, audit }) => {
  await assertWithin(tx, a.workspace.id, "users");
  const role = await roleById(tx, input.role_id); assertMayHandle(a, role); if (role.permissions.some((p) => p.startsWith("portal."))) throw new UserError("Students and guardians are invited from the student’s own record, so the login is linked to the right student.", { role_id: "Not here." });
  const campuses = await workplace(a, tx, fd, input.department_id);
  if (await tx.maybe("select 1 from memberships m join users u on u.id=m.user_id where u.email=$1 and m.tenant_id=$2 and m.status='active'", [input.email, a.workspace.id])) throw new UserError("That person is already a member of this workspace.", { email: "Already a member." });
  await tx.exec("update invitations set status='revoked' where email=$1 and status='pending'", [input.email]);
  const token = randomToken();
  const inv = await tx.one<{ id: string }>(`insert into invitations(tenant_id, email, role_id, department_id, campus_ids, token_hash, invited_by, expires_at) values ($1,$2,$3,$4,$5,$6,$7, now() + interval '7 days') returning id`, [a.workspace.id, input.email, input.role_id, input.department_id ?? null, campuses, sha256(token), a.user.id]);
  await queueEmail(tx, { ...mails.invite(input.email, a.workspace.name, role.name, token), tenantId: a.workspace.id }); await audit("user.invited", "invitation", inv.id, { email: input.email, role: role.key, department: input.department_id, campuses });
  return { message: `Invitation sent to ${input.email}. It is valid for 7 days.` };
} });
export const revokeInvite = tenantAction({ perm: ["users.manage"], schema: z.object({ id: zs.uuid }), handler: async ({ tx, input, audit }) => { await tx.exec("update invitations set status='revoked' where id=$1 and status='pending'", [input.id]); await audit("user.invite_revoked", "invitation", input.id); return { message: "Invitation revoked. The link no longer works." }; } });
export const setMemberStatus = tenantAction({ perm: ["users.manage"], schema: z.object({ id: zs.uuid, to: z.enum(["active", "suspended", "removed"]), reason: zs.reason }), handler: async ({ a, tx, input, audit }) => {
  await tx.exec("select pg_advisory_xact_lock(hashtext('members:' || $1))", [a.workspace.id]);
  const m = await tx.maybe<{ user_id: string; role_id: string }>("select user_id, role_id from memberships where id=$1 for update", [input.id]); if (!m) throw new UserError("Member not found."); if (m.user_id === a.user.id) throw new UserError("You cannot change your own access."); const role = await roleById(tx, m.role_id); assertMayHandle(a, role);
  if (input.to !== "active" && role.key === "owner" && (await ownersLeft(tx, input.id)) === 0) throw new UserError("A workspace must keep at least one active owner.");
  if (input.to === "active") await assertWithin(tx, a.workspace.id, "users");
  await tx.exec("update memberships set status=$2 where id=$1", [input.id, input.to]);
  if (input.to !== "active") await tx.exec("update sessions set tenant_id=null where user_id=$1 and tenant_id=$2", [m.user_id, a.workspace.id]);
  await audit(`user.${input.to}`, "membership", input.id, {}, input.reason); return { message: input.to === "active" ? "Access restored." : "Access removed; their active sessions in this workspace ended." };
} });
/** Role, department and campuses together: these decide what the person can do and whose records they see. Applies on their next click. */
export const changeMemberAccess = tenantAction({ perm: ["users.manage"], schema: z.object({ id: zs.uuid, version: zs.version, role_id: zs.uuid, department_id: zs.optUuid, reason: zs.reason }).passthrough(), handler: async ({ a, tx, input, fd, audit }) => {
  await tx.exec("select pg_advisory_xact_lock(hashtext('members:' || $1))", [a.workspace.id]); // two owners cannot demote each other at the same moment
  const m = await tx.maybe<{ user_id: string; role_id: string; version: number; linked: boolean; campus_ids: string[] }>("select user_id, role_id, version, (student_id is not null or guardian_of is not null) as linked, campus_ids from memberships where id=$1 for update", [input.id]); if (!m) throw new UserError("Member not found.");
  if (m.version !== input.version) throw new ConflictError(); if (m.user_id === a.user.id) throw new UserError("You cannot change your own role."); if (m.linked) throw new UserError("This login belongs to a student or guardian; manage it from the student’s record.");
  const from = await roleById(tx, m.role_id), to = await roleById(tx, input.role_id); assertMayHandle(a, from); assertMayHandle(a, to); if (to.permissions.some((p) => p.startsWith("portal."))) throw new UserError("Students and guardians are invited from the student’s own record.", { role_id: "Not here." });
  if (a.membership.campusIds.length && !(m.campus_ids.length && m.campus_ids.every((c) => a.membership.campusIds.includes(c)))) throw new ForbiddenError("This person works outside your campuses.");
  const campuses = await workplace(a, tx, fd, input.department_id); if (from.key === "owner" && to.key !== "owner" && (await ownersLeft(tx, input.id)) === 0) throw new UserError("A workspace must keep at least one active owner.");
  await tx.exec("update memberships set role_id=$2, department_id=$3, campus_ids=$4 where id=$1", [input.id, to.id, input.department_id ?? null, campuses]); await audit("user.access_changed", "membership", input.id, { from: from.key, to: to.key, department: input.department_id ?? null, campuses }, input.reason); return { message: "Access updated. It applies from their next click." };
} });
export const saveRole = tenantAction({ perm: ["roles.manage"], schema: z.object({ id: zs.uuid, name: zs.str(80), reason: zs.reason }).passthrough(), handler: async ({ tx, input, fd, audit }) => {
  const role = await tx.maybe<{ key: string; permissions: string[] }>("select key, permissions from roles where id=$1 for update", [input.id]); if (!role) throw new UserError("Role not found.");
  const perms = fd.getAll("perm").map(String).filter((p) => (ALL_PERMS as string[]).includes(p));
  if (role.key === "owner") for (const need of ["users.manage", "roles.manage", "billing.manage"]) if (!perms.includes(need)) throw new UserError("The owner role must keep user, role and billing management so the workspace cannot be locked out.");
  await tx.exec("update roles set name=$2, permissions=$3 where id=$1", [input.id, input.name, perms]);
  await audit("role.updated", "role", input.id, { added: perms.filter((p) => !role.permissions.includes(p)), removed: role.permissions.filter((p) => !perms.includes(p)) }, input.reason); return { message: "Role saved. Changes apply to members immediately." };
} });
export const createRole = tenantAction({ perm: ["roles.manage"], schema: z.object({ name: zs.str(80), key: z.string().regex(/^[a-z][a-z0-9_]{2,30}$/, "Lower-case letters, digits and underscores (3–30).") }), handler: async ({ a, tx, input, audit }) => {
  const r = await tx.one<{ id: string }>("insert into roles(tenant_id, key, name, permissions) values ($1,$2,$3,'{}') returning id", [a.workspace.id, input.key, input.name]); await audit("role.created", "role", r.id); return { redirect: `/app/people/roles/${r.id}` };
} });
