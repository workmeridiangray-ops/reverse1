import type { Config } from "tailwindcss";
import { font, fontSize, radius, shadow, tailwindColors } from "./lib/design/tokens";
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    colors: { transparent: "transparent", current: "currentColor", ...(tailwindColors() as Record<string, string>),
      ...((tailwindColors() as unknown as { status: Record<string, Record<string, string>> }).status) },
    fontFamily: { sans: [...font.sans], mono: [...font.mono] }, fontSize: fontSize as unknown as NonNullable<Config["theme"]>["fontSize"], borderRadius: { none: "0", ...radius },
    extend: { boxShadow: shadow, minHeight: { touch: "2.75rem" }, minWidth: { touch: "2.75rem" }, maxWidth: { page: "88rem", prose: "42rem" } },
  },
  plugins: [],
};
export default config;
