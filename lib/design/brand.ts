import { contrast } from "./contrast"; import { triplet } from "./tokens";
const mix = (hex: string, withHex: string, w: number) => { const a = parseInt(hex.slice(1), 16), b = parseInt(withHex.slice(1), 16); const c = (s: number) => Math.round(((a >> s) & 255) * (1 - w) + ((b >> s) & 255) * w); return "#" + [16, 8, 0].map((s) => c(s).toString(16).padStart(2, "0")).join("").toUpperCase(); };
/** A tenant brand colour must keep white text on it readable and stay distinguishable as a link colour on white/canvas. */
export const MIN_BRAND_CONTRAST = 7;
export const isUsableBrand = (hex: string) => /^#[0-9A-Fa-f]{6}$/.test(hex) && contrast(hex.toUpperCase(), "#FFFFFF") >= MIN_BRAND_CONTRAST;
/** CSS overriding the brand ramp in LIGHT mode only (dark mode keeps its own audited palette). Returns "" for a missing or unusable colour. */
export function brandCss(hex: string | null | undefined): string {
  if (!hex || !isUsableBrand(hex)) return ""; const b = hex.toUpperCase();
  const v = { 700: b, 800: mix(b, "#000000", 0.25), 600: mix(b, "#FFFFFF", 0.15), 200: mix(b, "#FFFFFF", 0.7), 100: mix(b, "#FFFFFF", 0.84), 50: mix(b, "#FFFFFF", 0.92) };
  const vars = Object.entries(v).map(([k, c]) => `--c-brand-${k}:${triplet(c)}`).join(";");
  return `html[data-theme="light"]{${vars}}@media (prefers-color-scheme:light){html[data-theme="system"]{${vars}}}`;
}
export const brandRamp = (hex: string) => ({ 700: hex, 50: mix(hex, "#FFFFFF", 0.92) });
