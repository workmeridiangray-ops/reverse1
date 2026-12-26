import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react"; import { cookies } from "next/headers"; import { themeCss } from "@/lib/design/tokens";
export const metadata: Metadata = { title: { default: "CampusRun — College & University ERP", template: "%s · CampusRun" }, description: "Admissions, registration, attendance, examinations, results, fees and campus operations." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#244B78" };
export default async function RootLayout({ children }: { children: ReactNode }) {
  const t = (await cookies()).get("theme")?.value; const theme = t === "light" || t === "dark" ? t : "system";
  return (<html lang="en" data-theme={theme}><head><style dangerouslySetInnerHTML={{ __html: themeCss() }} /></head><body className="min-h-screen"><a href="#main" className="skip-link">Skip to content</a>{children}</body></html>);
}
