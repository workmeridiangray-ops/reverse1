import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
export const metadata: Metadata = { title: { default: "CampusRun — College & University ERP", template: "%s · CampusRun" }, description: "Admissions, registration, attendance, examinations, results, fees and campus operations." };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#244B78" };
export default function RootLayout({ children }: { children: ReactNode }) {
  return (<html lang="en"><body className="min-h-screen"><a href="#main" className="skip-link">Skip to content</a>{children}</body></html>);
}
