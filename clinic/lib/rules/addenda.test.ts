import { describe, expect, it } from "vitest";
import { addendumTitle, MAX_ADDENDUM_LENGTH, validateAddendum } from "./addenda";

describe("validateAddendum", () => {
  it("accepts an additional note with no section", () => expect(validateAddendum({ kind: "additional", section: null, body: "Lab result received." })).toEqual({}));
  it("a correction must name the part it corrects", () => {
    expect(validateAddendum({ kind: "correction", section: null, body: "Dose was 5 mg." }).section).toMatch(/which part/);
    expect(validateAddendum({ kind: "correction", section: "plan", body: "Dose was 5 mg." })).toEqual({});
  });
  it("rejects unknown kinds and sections", () => {
    expect(validateAddendum({ kind: "x", section: null, body: "long enough" }).kind).toBeDefined();
    expect(validateAddendum({ kind: "additional", section: "nope", body: "long enough" }).section).toBeDefined();
  });
  it("body: too short and too long", () => {
    expect(validateAddendum({ kind: "additional", section: null, body: "  hi " }).body).toBeDefined();
    expect(validateAddendum({ kind: "additional", section: null, body: "x".repeat(MAX_ADDENDUM_LENGTH + 1) }).body).toMatch(/under/);
  });
});
describe("addendumTitle", () => {
  it("names the section", () => {
    expect(addendumTitle("correction", "plan")).toBe("Correction to plan");
    expect(addendumTitle("additional", null)).toBe("Additional information");
    expect(addendumTitle("additional", "objective")).toBe("Additional information (objective)");
  });
});
