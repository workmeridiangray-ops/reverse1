import { describe, expect, test } from "vitest";
import { displayValue, parseCustomValues, type FieldDef } from "./customfields";

const defs: FieldDef[] = [
  { id: "1", key: "region", label: "Region", type: "select", options: ["North", "South"], required: true, active: true },
  { id: "2", key: "score", label: "Score", type: "number", options: null, required: false, active: true },
  { id: "3", key: "since", label: "Since", type: "date", options: null, required: false, active: true },
  { id: "4", key: "vip", label: "VIP", type: "checkbox", options: null, required: false, active: true },
  { id: "5", key: "old", label: "Old", type: "text", options: null, required: true, active: false },
];
const form = (o: Record<string, string>) => (n: string) => o[n];

describe("custom field form parsing", () => {
  test("typed values", () => {
    const r = parseCustomValues(defs, form({ cf_region: "North", cf_score: "7.5", cf_since: "2026-02-28", cf_vip: "on", cf_old: "ignored" }));
    expect(r.errors).toEqual([]);
    expect(r.custom).toEqual({ region: "North", score: 7.5, since: "2026-02-28", vip: true });
  });
  test("errors name the field; required and inactive handling", () => {
    const r = parseCustomValues(defs, form({ cf_region: "East", cf_score: "abc", cf_since: "2026-02-30" }));
    expect(r.errors).toEqual(["Region must be one of: North, South", "Score must be a number", "Since must be a real date"]);
    expect(parseCustomValues(defs, form({})).errors).toEqual(["Region is required"]); // inactive "Old" is never required
    expect(parseCustomValues(defs, form({ cf_region: "South", cf_score: "" })).custom).toEqual({ region: "South" });
  });
  test("drafts may skip required fields when asked to", () => {
    expect(parseCustomValues(defs, form({}), { enforceRequired: false })).toEqual({ custom: {}, errors: [] });
    expect(parseCustomValues(defs, form({ cf_region: "East" }), { enforceRequired: false }).errors).toEqual(["Region must be one of: North, South"]); // still validates what was entered
  });
  test("display", () => {
    expect(displayValue({ type: "checkbox" }, true)).toBe("Yes");
    expect(displayValue({ type: "text" }, undefined)).toBe("—");
    expect(displayValue({ type: "number" }, 7.5)).toBe("7.5");
  });
});
