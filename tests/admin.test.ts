import { beforeAll, describe, expect, it } from "vitest";
import { type World, seedCompany, mkUser } from "./helpers";
import * as pf from "@/lib/server/platform";
import * as bill from "@/lib/server/billing";
import { plat } from "@/lib/server/db";

let W: World, staff: string;
beforeAll(async () => { W = await seedCompany("limits"); staff = await mkUser("staff-billing@t.test"); });
const set = (max: number, o: Partial<Parameters<typeof pf.setLimitOverride>[1]> = {}) => pf.setLimitOverride(staff, { companyId: W.companyId, kind: "plants", max, reason: "Pilot deal", ...o });
describe("per-company limit overrides", () => {
  it("raises and lowers one company's limit without touching its plan or other companies", async () => {
    await expect(bill.assertWithin(W.companyId, "plants")).rejects.toThrow(/plan allows 1 plants/);
    await set(3); await bill.assertWithin(W.companyId, "plants"); expect(await bill.limitsOf(W.companyId)).toMatchObject({ plants: 3, users: 5, overridden: ["plants"] });
    const o = await seedCompany("limits-other"); expect((await bill.limitsOf(o.companyId)).plants).toBe(1);
    expect((await set(0)).below).toBe(true); await expect(bill.assertWithin(W.companyId, "plants")).rejects.toThrow(/agreed limit is 0 plants/);   // zero is a real limit, not "unset"
    expect((await plat("select count(*)::int n from company_limit_overrides where company_id=$1 and revoked_at is null", [W.companyId])).rows[0].n).toBe(1);
  });
  it("expires by itself, can be removed, and is audited with its reason", async () => {
    await set(9); await plat("update company_limit_overrides set expires_at=now()-interval '1 second' where company_id=$1 and revoked_at is null", [W.companyId]); expect((await bill.limitsOf(W.companyId)).plants).toBe(1);
    await set(4); const id = (await plat("select id from company_limit_overrides where company_id=$1 and revoked_at is null", [W.companyId])).rows[0].id; await pf.removeLimitOverride(staff, id);
    expect((await bill.limitsOf(W.companyId)).plants).toBe(1); await expect(pf.removeLimitOverride(staff, id)).rejects.toThrow(/already removed/);
    expect((await plat("select reason from audit_log where company_id=$1 and action='platform.limit_override' limit 1", [W.companyId])).rows[0].reason).toBe("Pilot deal");
  });
  it("counts towards a plan change, and rejects bad input", async () => {
    const starter = (await bill.currentPlanVersions()).find((p) => p.code === "starter"); await set(0);
    expect((await bill.planChangePreview(W.companyId, starter.version_id, "monthly")).excess).toEqual([{ kind: "plants", using: 1, allowed: 0 }]);
    await expect(set(1.5)).rejects.toThrow(/whole number/); await expect(set(NaN)).rejects.toThrow(/whole number/); await expect(set(1, { reason: " " })).rejects.toThrow(/reason/); await expect(set(1, { expires: "2020-01-01" })).rejects.toThrow(/today or later/);
  });
});
describe("incidents", () => {
  const base = { title: "Payments delayed", severity: "major" as const, affected: "Payments", body: "Looking into it", public: false };
  it("stays internal until published, then resolves and reopens with full history", async () => {
    const i = await pf.openIncident(staff, base); expect(await pf.incidents({ publicOnly: true })).toEqual([]); expect(await pf.activePublicIncident()).toBeUndefined();
    await pf.updateIncident(staff, i.id, "identified", "Provider outage", true); expect((await pf.activePublicIncident())!.title).toBe("Payments delayed");
    await pf.updateIncident(staff, i.id, "resolved", "Fixed", true); expect(await pf.activePublicIncident()).toBeUndefined();
    const [p] = await pf.incidents({ publicOnly: true }); expect(p!.updates.map((u) => u.status)).toEqual(["resolved", "identified", "investigating"]); expect(JSON.stringify(p)).not.toContain(staff);
    await pf.updateIncident(staff, i.id, "monitoring", "It came back", true); expect((await pf.incidents({ publicOnly: true }))[0]!.resolved_at).toBeNull();
  });
  it("shows the most severe open incident first and hides old resolved ones", async () => {
    await pf.openIncident(staff, { ...base, title: "Everything is down", severity: "critical", public: true }); expect((await pf.activePublicIncident())!.severity).toBe("critical");
    await plat("update platform_incidents set status='resolved', resolved_at=now()-interval '31 days'"); expect(await pf.incidents({ publicOnly: true })).toEqual([]); expect(await pf.incidents({ publicOnly: false })).toHaveLength(2);
    await expect(pf.openIncident(staff, { ...base, body: "" })).rejects.toThrow(/what you know/);
  });
});
