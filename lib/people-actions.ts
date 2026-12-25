"use server";
import { z } from "zod";
import { tenantAction, zs } from "./action";
import { mails, queueEmail } from "./email";
import { randomToken, sha256 } from "./crypto";
import { UserError } from "./errors";
import { ALL_PERMS } from "./perm";
import { assertWithin } from "./tenants";
const ownersLeft = async (tx: import("./db").Tx, excluding: string) => (await tx.one<{ n: number }>("select count(*)::int as n from memberships m join roles r on r.id=m.role_id and r.tenant_id=m.tenant_id where r.key='owner' and m.status='active' and m.id<>$1", [excluding])).n;
export const inviteUser = tenantAction({ perm: ["users.manage"], schema: z.object({ email: zs.email, role_id: zs.uuid, department_id: zs.optUuid, student_id: zs.optUuid }), handler: async ({ a, tx, input, audit }) => {
  await assertWithin(tx, a.workspace.id, "users");
  const role = await tx.maybe<{ name: string; key: string }>("select name, key from roles where id=$1", [input.role_id]); if (!role) throw new UserError("Choose a role.", { role_id: "Invalid role." });
  if (role.key === "owner" && !a.membership.permissions.includes("roles.manage")) throw new UserError("Only someone who can manage roles may invite another owner.");
  if (await tx.maybe("select 1 from memberships m join users u on u.id=m.user_id where u.email=$1 and m.tenant_id=$2 and m.status='active'", [input.email, a.workspace.id])) throw new UserError("That person is already a member of this workspace.", { email: "Already a member." });
  await tx.exec("update invitations set status='revoked' where email=$1 and status='pending'", [input.email]);
  const token = randomToken();
  const inv = await tx.one<{ id: string }>(`insert into invitations(tenant_id, email, role_id, department_id, student_id, token_hash, invited_by, expires_at) values ($1,$2,$3,$4,$5,$6,$7, now() + interval '7 days') returning id`, [a.workspace.id, input.email, input.role_id, input.department_id ?? null, input.student_id ?? null, sha256(token), a.user.id]);
  await queueEmail(tx, { ...mails.invite(input.email, a.workspace.name, role.name, token), tenantId: a.workspace.id }); await audit("user.invited", "invitation", inv.id, { email: input.email, role: role.key });
  return { message: `Invitation sent to ${input.email}. It is valid for 7 days.` };
} });
export const revokeInvite = tenantAction({ perm: ["users.manage"], schema: z.object({ id: zs.uuid }), handler: async ({ tx, input, audit }) => { await tx.exec("update invitations set status='revoked' where id=$1 and status='pending'", [input.id]); await audit("user.invite_revoked", "invitation", input.id); return { message: "Invitation revoked. The link no longer works." }; } });
export const setMemberStatus = tenantAction({ perm: ["users.manage"], schema: z.object({ id: zs.uuid, to: z.enum(["active", "suspended", "removed"]), reason: zs.reason }), handler: async ({ a, tx, input, audit }) => {
  const m = await tx.maybe<{ user_id: string; key: string }>("select m.user_id, r.key from memberships m join roles r on r.id=m.role_id and r.tenant_id=m.tenant_id where m.id=$1", [input.id]); if (!m) throw new UserError("Member not found.");
  if (m.user_id === a.user.id) throw new UserError("You cannot change your own access.");
  if (input.to !== "active" && m.key === "owner" && (await ownersLeft(tx, input.id)) === 0) throw new UserError("A workspace must keep at least one active owner.");
  if (input.to === "active") await assertWithin(tx, a.workspace.id, "users");
  await tx.exec("update memberships set status=$2 where id=$1", [input.id, input.to]);
  if (input.to !== "active") await tx.exec("update sessions set tenant_id=null where user_id=$1 and tenant_id=$2", [m.user_id, a.workspace.id]);
  await audit(`user.${input.to}`, "membership", input.id, {}, input.reason); return { message: input.to === "active" ? "Access restored." : "Access removed; their active sessions in this workspace ended." };
} });
export const changeMemberRole = tenantAction({ perm: ["users.manage", "roles.manage"], schema: z.object({ id: zs.uuid, role_id: zs.uuid, reason: zs.reason }), handler: async ({ a, tx, input, audit }) => {
  const m = await tx.maybe<{ user_id: string; key: string }>("select m.user_id, r.key from memberships m join roles r on r.id=m.role_id and r.tenant_id=m.tenant_id where m.id=$1", [input.id]); if (!m) throw new UserError("Member not found.");
  const to = await tx.one<{ key: string }>("select key from roles where id=$1", [input.role_id]); if (m.user_id === a.user.id) throw new UserError("You cannot change your own role.");
  if (m.key === "owner" && to.key !== "owner" && (await ownersLeft(tx, input.id)) === 0) throw new UserError("A workspace must keep at least one active owner.");
  await tx.exec("update memberships set role_id=$2 where id=$1", [input.id, input.role_id]); await audit("user.role_changed", "membership", input.id, { from: m.key, to: to.key }, input.reason); return { message: "Role changed." };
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
