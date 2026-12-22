import { describe, expect, it } from "vitest";
import { canInvite, invitationState, validateInvitation, validatePassword } from "./invitations";
import { ROLES } from "./routing";

describe("canInvite", () => it("only administrators", () => { for (const r of ROLES) expect(canInvite(r), r).toBe(r === "admin"); }));

describe("invitationState", () => {
  const now = new Date("2026-11-13T12:00:00Z");
  it("pending until it expires, then expired", () => {
    expect(invitationState({ status: "pending", expiresAt: "2026-11-14T00:00:00Z" }, now)).toBe("pending");
    expect(invitationState({ status: "pending", expiresAt: "2026-11-13T12:00:00Z" }, now)).toBe("expired");
    expect(invitationState({ status: "pending", expiresAt: "2026-11-01T00:00:00Z" }, now)).toBe("expired");
  });
  it("accepted and revoked stay as they are", () => {
    expect(invitationState({ status: "accepted", expiresAt: "2020-01-01" }, now)).toBe("accepted");
    expect(invitationState({ status: "revoked", expiresAt: "2099-01-01" }, now)).toBe("revoked");
  });
});

describe("validateInvitation", () => {
  const ok = { email: "a@b.co", fullName: "Ada Lovelace", role: "doctor", patientId: null };
  it("accepts a valid staff invitation", () => expect(validateInvitation(ok)).toEqual({}));
  it.each(["", "nope", "a@b", "a @b.co", "a@b.c"])("rejects email %j", (email) => expect(validateInvitation({ ...ok, email }).email).toBeDefined());
  it("needs a name and a known role", () => {
    expect(validateInvitation({ ...ok, fullName: " " }).fullName).toBeDefined();
    expect(validateInvitation({ ...ok, role: "owner" }).role).toBeDefined();
  });
  it("patient accounts need a patient record; staff accounts must not have one", () => {
    expect(validateInvitation({ ...ok, role: "patient" }).patient).toBeDefined();
    expect(validateInvitation({ ...ok, role: "patient", patientId: "p1" })).toEqual({});
    expect(validateInvitation({ ...ok, patientId: "p1" }).patient).toBeDefined();
  });
});

describe("validatePassword", () => {
  it("length, match, not one repeated character", () => {
    expect(validatePassword("correct-horse-battery", "correct-horse-battery")).toBeNull();
    expect(validatePassword("short", "short")).toMatch(/at least 12/);
    expect(validatePassword("correct-horse-battery", "different-horse-battery")).toMatch(/don't match/);
    expect(validatePassword("aaaaaaaaaaaaaaaa", "aaaaaaaaaaaaaaaa")).toMatch(/repeated/);
  });
});
