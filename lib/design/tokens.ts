/** Design tokens (scope palette: #F7F8FA, #FFFFFF, #17212F, #526174, #D9DFE7, #244B78). tailwind.config.ts reads from here. */
export const color = {
  canvas: "#F7F8FA", surface: "#FFFFFF", sunken: "#EEF1F5", line: { DEFAULT: "#D9DFE7", strong: "#748295" },
  ink: { 900: "#17212F", 700: "#37465A", 500: "#526174", 300: "#9AA6B5" },
  brand: { 50: "#EAF0F8", 100: "#D5E1F0", 200: "#AFC5E0", 600: "#2F5D91", 700: "#244B78", 800: "#1A3859" },
  focus: "#B45309",
  status: { ok: { fg: "#1B5E36", bg: "#E3F1E7", line: "#A6CFB2" }, warn: { fg: "#734600", bg: "#FCF0D6", line: "#E3C27C" }, danger: { fg: "#9B2318", bg: "#FBE6E3", line: "#E6AAA2" },
    info: { fg: "#1D4A85", bg: "#E4EDF9", line: "#A7C0E4" }, neutral: { fg: "#45505A", bg: "#ECEEF0", line: "#C6CCD1" }, critical: { fg: "#FFFFFF", bg: "#9B2318", line: "#7A1B12" } },
} as const;
/** Dark palette: same shape as `color`, checked against the same WCAG rules in tokens.test.ts. `white` is the "on-brand" text colour and flips to dark because brand-700 becomes a light blue in dark mode. */
export const darkColor = {
  canvas: "#0E141C", surface: "#151D28", sunken: "#0B1017", line: { DEFAULT: "#2B3747", strong: "#7C8CA0" },
  ink: { 900: "#EEF2F7", 700: "#CBD5E1", 500: "#9FB0C4", 300: "#6B7C90" },
  brand: { 50: "#14233A", 100: "#1B3050", 200: "#2B4A75", 600: "#7FA8DC", 700: "#9DBDE8", 800: "#BCD3F0" },
  focus: "#F59E0B", white: "#0B1220",
  status: { ok: { fg: "#7DD3A0", bg: "#12281B", line: "#2C5A3E" }, warn: { fg: "#F2C066", bg: "#2D2410", line: "#6B5420" }, danger: { fg: "#FF9C90", bg: "#321614", line: "#7A3A33" },
    info: { fg: "#9CC0F5", bg: "#12233D", line: "#2F4F80" }, neutral: { fg: "#C3CBD3", bg: "#1D242C", line: "#3C4650" }, critical: { fg: "#FFFFFF", bg: "#C2382A", line: "#E26A5C" } },
} as const;
type Tree = { [k: string]: string | Tree };
/** "#RRGGBB" -> "R G B" so Tailwind opacity modifiers (bg-ink-900/40) keep working with CSS variables. */
export const triplet = (hex: string) => { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`; };
const walk = (t: Tree, path: string[] = []): Array<[string, string]> => Object.entries(t).flatMap(([k, v]) => typeof v === "string" ? [[[...path, k].filter((x) => x !== "DEFAULT").join("-"), v] as [string, string]] : walk(v, [...path, k]));
const withWhite = (c: object): Tree => ({ white: "#FFFFFF", ...(c as Tree) });
/** CSS for light + dark (+ "system" following the OS). Injected once in the root layout. */
export function themeCss() {
  const block = (c: object) => walk(withWhite(c)).map(([n, v]) => `--c-${n}:${triplet(v)}`).join(";");
  return `:root{${block(color)};color-scheme:light}html[data-theme="dark"]{${block(darkColor)};color-scheme:dark}@media (prefers-color-scheme:dark){html[data-theme="system"]{${block(darkColor)};color-scheme:dark}}`;
}
/** Tailwind colour map: every token resolves to its CSS variable. */
export function tailwindColors() {
  const build = (t: Tree, path: string[] = []): Tree => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === "string" ? `rgb(var(--c-${[...path, k].filter((x) => x !== "DEFAULT").join("-")}) / <alpha-value>)` : build(v, [...path, k])]));
  return build(withWhite(color));
}
export const font = { sans: ["Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"], mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"] } as const;
export const fontSize = { caption: ["0.8125rem", { lineHeight: "1.25rem" }], sm: ["0.9375rem", { lineHeight: "1.375rem" }], base: ["1rem", { lineHeight: "1.625rem" }], lg: ["1.125rem", { lineHeight: "1.75rem" }],
  title: ["1.25rem", { lineHeight: "1.75rem" }], heading: ["1.625rem", { lineHeight: "2.125rem", letterSpacing: "-0.01em" }], display: ["2.125rem", { lineHeight: "2.625rem", letterSpacing: "-0.015em" }] } as const;
export const radius = { sm: "6px", DEFAULT: "8px", lg: "12px", pill: "999px" } as const;
export const shadow = { card: "0 1px 0 rgba(23,33,47,0.04), 0 1px 3px rgba(23,33,47,0.08)", raised: "0 2px 4px rgba(23,33,47,0.06), 0 8px 24px rgba(23,33,47,0.10)" } as const;
