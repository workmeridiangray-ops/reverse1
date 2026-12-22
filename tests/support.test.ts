import { beforeAll, describe, expect, it } from "vitest";
import { type World, seedCompany, mkUser, inCo } from "./helpers";
import * as sup from "@/lib/server/support";
import { plat, tx } from "@/lib/server/db";
import { switchWorkspace } from "@/lib/server/accounts";

let W: World, staff: { id: string; email: string }, other: { id: string; email: string };
const mk = async (email: string, role: string | null) => { const id = await mkUser(email); await plat("update users set platform_role=$2 where id=$1", [id, role]); return { id, email }; };
const session = async (uid: string) => (await plat("insert into sessions(user_id,token_hash,expires_at,mfa_ok) values ($1,gen_random_uuid()::text,now()+interval '1 day',true) returning id", [uid])).rows[0].id as string;
const grant = async (uid: string, status = "approved", hours = 4) => (await plat("insert into support_access(company_id,requested_by,reason,status,expires_at) values ($1,$2,'Stock looks wrong',$3,now()+($4||' hours')::interval) returning id", [W.companyId, uid, status, String(hours)])).rows[0].id as string;
const bound = async (sid: string) => (await plat("select support_access_id a from sessions where id=$1", [sid])).rows[0].a;
beforeAll(async () => { W = await seedCompany("supported"); staff = await mk("sup1@t.test", "support"); other = await mk("sup2@t.test", "support"); });

describe("support view", () => {
  it("opens only for the approved requester, while the approval lasts", async () => {
    const id = await grant(staff.id); expect(await sup.activeGrant(id, staff.id)).toMatchObject({ companyId: W.companyId, name: "supported" }); expect(await sup.activeGrant(id, other.id)).toBeNull();
    for (const bad of [await grant(staff.id, "requested"), await grant(staff.id, "denied"), await grant(staff.id, "approved", -1)]) await expect(sup.enterWorkspace(await session(staff.id), staff, bad)).rejects.toThrow(/not approved, has ended/);
    await expect(sup.enterWorkspace(await session(other.id), staff, id)).rejects.toThrow(/sign-in expired/);   // someone else's session
  });
  it("stops at once when the person loses the support role or is suspended", async () => {
    const id = await grant(staff.id); for (const [sql, back] of [["platform_role='billing'", "platform_role='support'"], ["suspended=true", "suspended=false"]]) { await plat(`update users set ${sql} where id=$1`, [staff.id]); expect(await sup.activeGrant(id, staff.id)).toBeNull(); await plat(`update users set ${back} where id=$1`, [staff.id]); }
    expect(await sup.activeGrant(id, staff.id)).not.toBeNull();
  });
  it("tells the company once, records entry, views and exit, and never creates a membership", async () => {
    const id = await grant(staff.id), sid = await session(staff.id); const g = await sup.enterWorkspace(sid, staff, id); expect(await bound(sid)).toBe(id);
    await sup.logView(g, staff, "/app/inventory"); await sup.leaveWorkspace(sid, staff); expect(await bound(sid)).toBeNull(); await sup.enterWorkspace(sid, staff, id);
    expect((await plat("select action from audit_log where entity_id=$1 order by at", [id])).rows.map((r) => r.action)).toEqual(["support.enter", "support.view", "support.leave", "support.enter"]);
    expect((await plat("select count(*)::int n from notifications where company_id=$1 and user_id=$2 and title like 'Platform support opened%'", [W.companyId, W.userId])).rows[0].n).toBe(1);
    expect((await plat("select 1 from memberships where user_id=$1", [staff.id])).rowCount).toBe(0);
  });
  it("lets the company end it early, for that company only", async () => {
    const id = await grant(staff.id), sid = await session(staff.id); await sup.enterWorkspace(sid, staff, id); const o = await seedCompany("supported-other");
    await expect(sup.endAccess(o.companyId, { userId: o.userId }, id)).rejects.toThrow(/already ended/); expect(await sup.activeGrant(id, staff.id)).not.toBeNull();
    await sup.endAccess(W.companyId, { userId: W.userId }, id); expect(await sup.activeGrant(id, staff.id)).toBeNull(); expect(await bound(sid)).toBe(id);
    await expect(sup.endAccess(W.companyId, { userId: W.userId }, id)).rejects.toThrow(/already ended/);
  });
  it("switching to your own workspace leaves the view", async () => {
    const o = await seedCompany("support-own"); await plat("update users set platform_role='support' where id=$1", [o.userId]); const id = await grant(o.userId), sid = await session(o.userId);
    await sup.enterWorkspace(sid, { id: o.userId, email: "x" }, id); await switchWorkspace(sid, o.userId, o.companyId); expect(await bound(sid)).toBeNull();
  });
  it("read-only transactions refuse every write", async () => {
    const ctx = { companyId: W.companyId, userId: staff.id }; expect((await tx(async (c) => c.query("select 1 from items"), ctx, { readOnly: true })).rowCount).toBeGreaterThan(0);
    await expect(tx((c) => c.query("update items set name='x'"), ctx, { readOnly: true })).rejects.toThrow(/read-only transaction/); expect((await inCo(W, (c) => c.query("select 1 from items where name='x'"))).rowCount).toBe(0);
  });
});
