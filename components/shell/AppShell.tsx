"use client";
import Link from "next/link"; import { usePathname } from "next/navigation"; import { useState, type ReactNode } from "react"; import { Logo } from "./Logo";
import { FlashHost } from "@/components/ui/Flash";
export interface ShellNav { href: string; label: string }
export function AppShell({ logo, nav, workspace, role, userName, unread, banner, signOut, children, switchable }: { logo?: string; nav: ShellNav[]; workspace: string; role: string; userName: string; unread: number; banner?: ReactNode; signOut: ReactNode; children: ReactNode; switchable: boolean }) {
  const [open, setOpen] = useState(false); const path = usePathname();
  const active = (h: string) => (h === "/app" || h === "/app/portal" ? path === h : path === h || path.startsWith(h + "/"));
  return (<div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
    <aside className={`${open ? "block" : "hidden"} border-r border-line bg-surface lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto`} aria-label="Primary"><div className="hidden px-4 py-4 lg:block"><Link href="/app" className="no-underline"><Logo /></Link></div>
      <nav className="space-y-0.5 px-2 pb-4" aria-label="Workspace">{nav.map((n) => (<Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={active(n.href) ? "page" : undefined} className={`flex min-h-touch items-center rounded px-3 text-sm font-semibold no-underline ${active(n.href) ? "bg-brand-50 text-brand-700" : "text-ink-700 hover:bg-sunken"}`}>{n.label}</Link>))}</nav></aside>
    <div className="min-w-0"><header className="sticky top-0 z-20 border-b border-line bg-surface"><div className="flex flex-wrap items-center gap-2 px-4 py-2">
      <button type="button" className="inline-flex min-h-touch min-w-touch items-center justify-center rounded border border-line text-lg lg:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>☰</button>
      {logo ? <img src={logo} alt="" className="h-9 w-auto max-w-24 rounded bg-white object-contain" /> : null}
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold" data-testid="workspace-name">{workspace}</p><p className="truncate text-caption text-ink-500">{role} · {userName}</p></div>
      <form action="/app/search" method="get" role="search" className="hidden md:block"><label htmlFor="gsearch" className="sr-only">Search students, courses, applications</label><input id="gsearch" name="q" type="search" placeholder="Search…" className="min-h-touch w-56 rounded border border-line-strong px-3 text-sm" /></form>
      <Link href="/app/notifications" className="relative inline-flex min-h-touch items-center justify-center rounded border border-line px-3 text-sm font-semibold no-underline" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>🔔{unread ? <span className="ml-1 rounded-pill bg-danger-fg px-1.5 text-caption font-bold text-white">{unread > 99 ? "99+" : unread}</span> : null}</Link>
      {switchable ? <Link href="/workspaces" className="hidden min-h-touch items-center rounded border border-line px-3 text-sm font-semibold no-underline sm:inline-flex">Switch</Link> : null}
      <Link href="/account/security" className="hidden min-h-touch items-center rounded border border-line px-3 text-sm font-semibold no-underline sm:inline-flex">Account</Link>{signOut}</div>{banner}</header>
      <main id="main" className="mx-auto max-w-page px-4 py-6 sm:px-6">{children}</main><FlashHost /></div></div>);
}
