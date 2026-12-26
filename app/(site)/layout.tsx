import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/shell/Logo";
import { buttonClass } from "@/components/ui/Button";
import { getAuth } from "@/lib/auth/session"; import { cookies } from "next/headers"; import { ThemeSwitch } from "@/components/ui/ThemeSwitch";
const NAV = [["/features", "Features"], ["/solutions", "Solutions"], ["/pricing", "Pricing"], ["/add-ons", "Add-ons"], ["/help", "Help"], ["/updates", "Updates"], ["/demo", "Request a demo"], ["/contact", "Contact"]] as const;
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const a = await getAuth(); const tc = (await cookies()).get("theme")?.value; const theme = tc === "light" || tc === "dark" ? tc : "system";
  return (<div className="flex min-h-screen flex-col">
    <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-3 px-4 py-3">
      <Link href="/" className="no-underline" aria-label="CampusRun home"><Logo /></Link>
      <nav aria-label="Main" className="order-3 flex w-full gap-1 overflow-x-auto sm:order-2 sm:w-auto">{NAV.map(([h, l]) => <Link key={h} href={h} className="whitespace-nowrap rounded px-3 py-2 text-sm font-semibold text-ink-700 no-underline hover:bg-sunken">{l}</Link>)}</nav>
      <div className="order-2 flex gap-2 sm:order-3">{a ? <Link href="/app" className={buttonClass("primary", "sm")}>Open workspace</Link> : (<><Link href="/login" className={buttonClass("secondary", "sm")}>Sign in</Link><Link href="/signup" className={buttonClass("primary", "sm")}>Start free trial</Link></>)}</div></div></header>
    <main id="main" className="flex-1">{children}</main>
    <footer className="border-t border-line bg-surface"><div className="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm"><Logo /><ThemeSwitch current={theme} /><Link href="/legal/terms">Terms</Link><Link href="/legal/privacy">Privacy</Link><Link href="/legal/security">Security</Link><Link href="/contact">Contact</Link></div></footer></div>);
}
