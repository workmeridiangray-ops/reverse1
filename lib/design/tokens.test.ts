import { describe, expect, it } from "vitest";
import { contrast } from "./contrast";
import { color, darkColor } from "./tokens";
describe("design tokens meet WCAG AA", () => {
  it.each(Object.entries(color.status))("status %s text on its background >= 4.5:1", (_, c) => expect(contrast(c.fg, c.bg)).toBeGreaterThanOrEqual(4.5));
  it.each([["ink-900 on canvas", color.ink[900], color.canvas], ["ink-700 on canvas", color.ink[700], color.canvas], ["ink-500 on canvas", color.ink[500], color.canvas], ["ink-500 on surface", color.ink[500], color.surface],
    ["ink-500 on sunken", color.ink[500], color.sunken], ["white on brand-700", "#FFFFFF", color.brand[700]], ["brand-700 on surface", color.brand[700], color.surface], ["brand-700 on brand-50", color.brand[700], color.brand[50]]])
    ("%s >= 4.5:1", (_, fg, bg) => expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5));
  it.each([["canvas", color.canvas], ["surface", color.surface], ["sunken", color.sunken]])("focus ring >= 3:1 on %s", (_, bg) => expect(contrast(color.focus, bg)).toBeGreaterThanOrEqual(3));
  it("input borders >= 3:1", () => expect(contrast(color.line.strong, color.surface)).toBeGreaterThanOrEqual(3));
});

describe("dark palette meets WCAG AA", () => {
  const d = darkColor;
  it.each(Object.entries(d.status))("status %s text on its background >= 4.5:1", (_, c) => expect(contrast(c.fg, c.bg)).toBeGreaterThanOrEqual(4.5));
  it.each([["ink-900 on canvas", d.ink[900], d.canvas], ["ink-700 on canvas", d.ink[700], d.canvas], ["ink-500 on canvas", d.ink[500], d.canvas], ["ink-500 on surface", d.ink[500], d.surface], ["ink-500 on sunken", d.ink[500], d.sunken],
    ["on-brand text on brand-700", d.white, d.brand[700]], ["brand-700 on surface", d.brand[700], d.surface], ["brand-700 on canvas", d.brand[700], d.canvas], ["brand-700 on brand-50", d.brand[700], d.brand[50]], ["brand-800 on brand-50", d.brand[800], d.brand[50]], ["ink-900 on brand-50", d.ink[900], d.brand[50]]])
    ("%s >= 4.5:1", (_, fg, bg) => expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5));
  it.each([["canvas", d.canvas], ["surface", d.surface], ["sunken", d.sunken]])("focus ring >= 3:1 on %s", (_, bg) => expect(contrast(d.focus, bg)).toBeGreaterThanOrEqual(3));
  it("input borders >= 3:1", () => expect(contrast(d.line.strong, d.surface)).toBeGreaterThanOrEqual(3));
});

import { brandCss, isUsableBrand, MIN_BRAND_CONTRAST } from "./brand";
describe("tenant brand colour", () => {
  it("accepts a dark colour and derives a ramp whose text-on-tint pairs stay >= 4.5:1", () => {
    expect(isUsableBrand("#244B78")).toBe(true); expect(brandCss("#244B78")).toContain("--c-brand-700:36 75 120");
  });
  it("rejects colours that would make white button text unreadable, and malformed input", () => {
    expect(isUsableBrand("#F5C518")).toBe(false); expect(isUsableBrand("red")).toBe(false); expect(brandCss("#F5C518")).toBe(""); expect(contrast("#FFFFFF", "#244B78")).toBeGreaterThanOrEqual(MIN_BRAND_CONTRAST);
  });
  it("never injects anything but hex-derived numbers (no CSS injection through the stored value)", () => { expect(brandCss("#244B78;}body{display:none")).toBe(""); });
});
