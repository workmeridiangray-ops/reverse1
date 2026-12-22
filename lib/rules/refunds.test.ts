import { describe, expect, it } from "vitest";
import { decisionBlocker, refundableMinor, validateRefund } from "./refunds";

describe("refundableMinor", () => {
  it("is the payment less what is reserved, never negative", () => {
    expect(refundableMinor(10000, 0)).toBe(10000);
    expect(refundableMinor(10000, 3000)).toBe(7000);
    expect(refundableMinor(10000, 10000)).toBe(0);
    expect(refundableMinor(10000, 12000)).toBe(0);
  });
});
describe("validateRefund", () => {
  const ok = { amountMinor: 500, refundableMinor: 1000, reason: "Charged twice" };
  it("accepts a valid request, including the exact remaining amount", () => {
    expect(validateRefund(ok)).toEqual({});
    expect(validateRefund({ ...ok, amountMinor: 1000 })).toEqual({});
  });
  it.each([0, -1, 1.5, NaN])("rejects amount %s", (a) => expect(validateRefund({ ...ok, amountMinor: a }).amount).toBeDefined());
  it("rejects more than refundable", () => expect(validateRefund({ ...ok, amountMinor: 1001 }).amount).toMatch(/more than/));
  it("needs a real reason", () => {
    expect(validateRefund({ ...ok, reason: " ok " }).reason).toBeDefined();
    expect(validateRefund({ ...ok, reason: "x".repeat(301) }).reason).toMatch(/under/);
  });
});
describe("decisionBlocker: four eyes", () => {
  const base = { status: "pending" as const, requestedBy: "u1", decider: "u2", deciderRole: "admin" };
  it("a different administrator may decide", () => expect(decisionBlocker(base)).toBeNull());
  it("not the requester, even an admin", () => expect(decisionBlocker({ ...base, decider: "u1" })).toMatch(/someone other/));
  it("not reception or any non-admin", () => expect(decisionBlocker({ ...base, deciderRole: "receptionist" })).toMatch(/administrator/));
  it.each(["approved", "declined", "cancelled"] as const)("not once %s", (status) => expect(decisionBlocker({ ...base, status })).toMatch(/already/));
});
