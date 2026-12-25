import Link from "next/link"; import type { ReactNode } from "react";
import { Logo } from "@/components/shell/Logo"; import { Button } from "@/components/ui/Button"; import { signOut } from "@/lib/auth/actions"; import { requireUser } from "@/lib/auth/session";
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const a = await requireUser();
  return (<div className="min-h-screen"><header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-3 px-4 py-3"><Link href="/" className="no-underline"><Logo /></Link>
    <nav aria-label="Account" className="flex flex-wrap items-center gap-1 text-sm font-semibold"><Link href="/workspaces" className="rounded px-3 py-2 no-underline hover:bg-sunken">Workspaces</Link><Link href="/account/profile" className="rounded px-3 py-2 no-underline hover:bg-sunken">Profile</Link><Link href="/account/security" className="rounded px-3 py-2 no-underline hover:bg-sunken">Security</Link>{a.user.platformRole ? <Link href="/admin" className="rounded px-3 py-2 no-underline hover:bg-sunken">Platform admin</Link> : null}<form action={signOut}><Button variant="ghost" size="sm" type="submit">Sign out</Button></form></nav></div></header><main id="main" className="mx-auto max-w-3xl px-4 py-8">{children}</main></div>);
}
