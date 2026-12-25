import { describe, expect, it } from "vitest";
import { attendancePct, cgpa, computeResult, creditsEarned, dues, examEligibility, gpa, meritRank, roundHalfUp, validateGradeScale, type RegulationRules } from "./grades";
import { downgradeBlockers, invoiceTotals, prorateUpgrade, workspaceMode } from "./billing";
import { parseMoney, gst } from "./money";
import { overlaps } from "./time";
import { totpAt, verifyTotp } from "../auth/totp";

const rules: RegulationRules = { grade_scale: [{ min: 90, grade: "O", points: 10 }, { min: 80, grade: "A+", points: 9 }, { min: 70, grade: "A", points: 8 }, { min: 60, grade: "B+", points: 7 }, { min: 50, grade: "B", points: 6 }, { min: 40, grade: "C", points: 5 }, { min: 0, grade: "F", points: 0 }],
  pass_total_pct: 40, pass_external_pct: 35, gpa_decimals: 2, repeat_policy: "latest", attendance_min_pct: 75, min_credits_per_term: 12, max_credits_per_term: 24 };
const comps = [{ id: "i", kind: "internal" as const, weight_pct: 40, max_marks: 50 }, { id: "e", kind: "external" as const, weight_pct: 60, max_marks: 100 }];
const m = (id: string, marks: number | null, state: "entered" | "absent" | "withheld" = "entered", moderated: number | null = null) => ({ component_id: id, state, marks, moderated_marks: moderated });

describe("result computation (worked examples)", () => {
  it("40/50 internal + 75/100 external = 32 + 45 = 77 -> A (8)", () => expect(computeResult(comps, [m("i", 40), m("e", 75)], rules)).toEqual({ total_pct: 77, grade: "A", grade_points: 8, outcome: "pass" }));
  it("external below its own pass mark fails even if total passes", () => expect(computeResult(comps, [m("i", 50), m("e", 30)], rules).outcome).toBe("fail")); // 40+18=58 total but ext 30 < 35
  it("boundary 90.00 gets O; 89.99 gets A+", () => {
    expect(computeResult([{ id: "e", kind: "internal", weight_pct: 100, max_marks: 100 }], [m("e", 90)], rules).grade).toBe("O");
    expect(computeResult([{ id: "e", kind: "internal", weight_pct: 100, max_marks: 10000 }], [m("e", 8999)], rules).grade).toBe("A+");
  });
  it("moderated marks replace entered marks", () => expect(computeResult(comps, [m("i", 40, "entered", 50), m("e", 75)], rules).total_pct).toBe(85));
  it("absent, withheld and missing are never failures", () => {
    expect(computeResult(comps, [m("i", 40), m("e", null, "absent")], rules).outcome).toBe("absent");
    expect(computeResult(comps, [m("i", 40), m("e", null, "withheld")], rules).outcome).toBe("withheld");
    expect(computeResult(comps, [m("i", 40)], rules).outcome).toBe("incomplete");
  });
  it("rounds half up", () => { expect(roundHalfUp(8.125, 2)).toBe(8.13); expect(roundHalfUp(7.995, 2)).toBe(8); });
});
describe("GPA / CGPA", () => {
  const r = (course_id: string, credits: number, grade_points: number | null, outcome: any = "pass", term_order = 1) => ({ course_id, credits, grade_points, outcome, term_order });
  it("credit-weighted", () => expect(gpa([r("a", 4, 9), r("b", 3, 8), r("c", 3, 7)], 2)).toBe(8.1)); // (36+24+21)/10
  it("excludes withheld/incomplete/absent", () => expect(gpa([r("a", 4, 10), r("b", 4, null, "withheld"), r("c", 4, 0, "absent")], 2)).toBe(10));
  it("fail counts as zero points", () => expect(gpa([r("a", 3, 10), r("b", 3, 0, "fail")], 2)).toBe(5));
  it("repeat policy latest vs best", () => {
    const rs = [r("a", 4, 0, "fail", 1), r("a", 4, 6, "pass", 2), r("b", 4, 8, "pass", 1)];
    expect(cgpa(rs, { gpa_decimals: 2, repeat_policy: "latest" })).toBe(7); expect(creditsEarned(rs)).toBe(8);
    expect(cgpa([r("a", 4, 9, "pass", 1), r("a", 4, 6, "pass", 2)], { gpa_decimals: 2, repeat_policy: "best" })).toBe(9);
  });
  it("null when nothing is graded", () => expect(gpa([], 2)).toBeNull());
});
describe("attendance & eligibility", () => {
  const rows = [{ status: "present", held: true, on: "2026-01-05" }, { status: "absent", held: true, on: "2026-01-06" }, { status: "late", held: true, on: "2026-01-07" }, { status: "excused", held: true, on: "2026-01-08" }, { status: "absent", held: false, on: "2026-01-09" }] as const;
  it("cancelled classes and excused sessions do not count", () => expect(attendancePct([...rows])).toEqual({ pct: 66.67, attended: 2, counted: 3 }));
  it("late enrolment counts only sessions from enrolment", () => expect(attendancePct([...rows], "2026-01-07").pct).toBe(100));
  it("no sessions -> null, not 0%", () => expect(attendancePct([]).pct).toBeNull());
  it("shortage blocks; exception unblocks but stays recorded", () => {
    expect(examEligibility({ attendancePct: 60, minPct: 75, duesMinor: 0, hasException: false }).eligible).toBe(false);
    const e = examEligibility({ attendancePct: 60, minPct: 75, duesMinor: 100, hasException: true }); expect(e.eligible).toBe(true); expect(e.reasons.every((x) => x.includes("exception"))).toBe(true);
  });
});
describe("fees, billing, misc", () => {
  it("dues keep billed/concession/scholarship/paid distinct; sponsor receipts do not change dues", () => {
    expect(dues({ demand: 100000, adjustment: 0, concession: 10000, scholarship_award: 20000, payment: 30000, refund: 5000, sponsor_receipt: 20000 })).toBe(45000);
  });
  it("money parsing never rounds", () => { expect(parseMoney("1,250.50")).toBe(125050); expect(parseMoney("10.999")).toBeNull(); expect(parseMoney("abc")).toBeNull(); });
  it("GST 18% on 14,999.00 -> 2,699.82", () => expect(gst(1499900)).toBe(269982));
  it("coupon applies before tax", () => expect(invoiceTotals(100000, { percent_off: 10, amount_off_minor: null })).toEqual({ subtotal: 100000, discount: 10000, tax: 16200, total: 106200 }));
  it("upgrade proration is the difference for unused days", () => expect(prorateUpgrade({ oldMinor: 100000, newMinor: 300000, periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-01-31"), now: new Date("2026-01-16") })).toBe(100000));
  it("downgrade explains each excess resource", () => expect(downgradeBlockers({ students: 1200, users: 10, campuses: 2, storage_mb: 5 }, { students: 1000, users: 25, campuses: 1, storage_mb: 100 })).toHaveLength(2));
  it("workspace modes", () => {
    const now = new Date("2026-02-01");
    expect(workspaceMode({ tenantStatus: "active", subStatus: "active", trialEndsAt: null, graceEndsAt: null, now })).toBe("ok");
    expect(workspaceMode({ tenantStatus: "trial", subStatus: "trialing", trialEndsAt: new Date("2026-01-01"), graceEndsAt: null, now })).toBe("readonly");
    expect(workspaceMode({ tenantStatus: "past_due", subStatus: "past_due", trialEndsAt: null, graceEndsAt: new Date("2026-02-05"), now })).toBe("ok");
    expect(workspaceMode({ tenantStatus: "closed", subStatus: "active", trialEndsAt: null, graceEndsAt: null, now })).toBe("blocked");
  });
  it("merit ties share a rank", () => expect(meritRank([{ id: "a", score: 90 }, { id: "b", score: 90 }, { id: "c", score: 80 }, { id: "d", score: null }]).map((x) => x.rank)).toEqual([1, 1, 3]));
  it("grade scale validation", () => { expect(validateGradeScale(rules.grade_scale)).toBeNull(); expect(validateGradeScale([{ min: 50, grade: "P", points: 1 }, { min: 10, grade: "F", points: 0 }])).toMatch(/start at 0/); });
  it("time overlap is half-open", () => { expect(overlaps({ starts: "09:00", ends: "10:00" }, { starts: "10:00", ends: "11:00" })).toBe(false); expect(overlaps({ starts: "09:00", ends: "10:30" }, { starts: "10:00", ends: "11:00" })).toBe(true); });
  it("TOTP matches RFC 6238 vector", () => { const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; expect(totpAt(secret, 59_000)).toBe("287082"); expect(verifyTotp(secret, "287082", 59_000)).toBe(true); expect(verifyTotp(secret, "000000", 59_000)).toBe(false); });
});
