/** Design tokens (scope palette: #F7F8FA, #FFFFFF, #17212F, #526174, #D9DFE7, #244B78). tailwind.config.ts reads from here. */
export const color = {
  canvas: "#F7F8FA", surface: "#FFFFFF", sunken: "#EEF1F5", line: { DEFAULT: "#D9DFE7", strong: "#748295" },
  ink: { 900: "#17212F", 700: "#37465A", 500: "#526174", 300: "#9AA6B5" },
  brand: { 50: "#EAF0F8", 100: "#D5E1F0", 200: "#AFC5E0", 600: "#2F5D91", 700: "#244B78", 800: "#1A3859" },
  focus: "#B45309",
  status: { ok: { fg: "#1B5E36", bg: "#E3F1E7", line: "#A6CFB2" }, warn: { fg: "#734600", bg: "#FCF0D6", line: "#E3C27C" }, danger: { fg: "#9B2318", bg: "#FBE6E3", line: "#E6AAA2" },
    info: { fg: "#1D4A85", bg: "#E4EDF9", line: "#A7C0E4" }, neutral: { fg: "#45505A", bg: "#ECEEF0", line: "#C6CCD1" }, critical: { fg: "#FFFFFF", bg: "#9B2318", line: "#7A1B12" } },
} as const;
export const font = { sans: ["Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"], mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"] } as const;
export const fontSize = { caption: ["0.8125rem", { lineHeight: "1.25rem" }], sm: ["0.9375rem", { lineHeight: "1.375rem" }], base: ["1rem", { lineHeight: "1.625rem" }], lg: ["1.125rem", { lineHeight: "1.75rem" }],
  title: ["1.25rem", { lineHeight: "1.75rem" }], heading: ["1.625rem", { lineHeight: "2.125rem", letterSpacing: "-0.01em" }], display: ["2.125rem", { lineHeight: "2.625rem", letterSpacing: "-0.015em" }] } as const;
export const radius = { sm: "6px", DEFAULT: "8px", lg: "12px", pill: "999px" } as const;
export const shadow = { card: "0 1px 0 rgba(23,33,47,0.04), 0 1px 3px rgba(23,33,47,0.08)", raised: "0 2px 4px rgba(23,33,47,0.06), 0 8px 24px rgba(23,33,47,0.10)" } as const;
