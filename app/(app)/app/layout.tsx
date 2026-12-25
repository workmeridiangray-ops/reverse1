import Link from "next/link"; import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell"; import { Button } from "@/components/ui/Button"; import { requireTenant, isStaffRole, dbCtx } from "@/lib/auth/session"; import { signOut } from "@/lib/auth/actions"; import { run } from "@/lib/db"; import { PORTAL_NAV, STAFF_NAV } from "@/lib/nav";
export const dynamic = "force-dynamic";
export default async function AppLayout({ children }: { children: ReactNode }) {
  const a = await requireTenant(); const staff = isStaffRole(a);
  const items = (staff ? STAFF_NAV : PORTAL_NAV).filter((n) => !n.any || n.any.some((p) => a.membership.permissions.includes(p)));
  const d = await run(dbCtx(a), async (tx) => ({ news: await tx.q<{ id: string; title: string; body: string }>("select id, title, body from announcements where published_at <= now() and (expires_at is null or expires_at > now()) and (audience = 'all' or ($1 and audience = 'admins')) order by published_at desc limit 2", [a.membership.permissions.includes("workspace.manage")]).catch(() => []), unread: (await tx.one<{ n: number }>("select count(*)::int as n from notifications where user_id=$1 and read_at is null", [a.user.id])).n, ws: (await tx.one<{ n: number }>("select count(*)::int as n from memberships where user_id=$1 and status='active'", [a.user.id])).n }));
  const w = a.workspace, sub = w.subscription; let banner: ReactNode = null;
  const strip = (tone: string, c: ReactNode) => <div role="status" className={`border-t px-4 py-2 text-sm ${tone}`}>{c}</div>;
  const billing = a.membership.permissions.includes("billing.manage");
  if (w.mode === "readonly") banner = strip("border-danger-line bg-danger-bg text-danger-fg", <>This workspace is <b>read-only</b>{w.status === "suspended" ? " (suspended)" : " — your subscription needs attention"}. {billing ? <Link href="/app/billing">Open Billing to restore access</Link> : "Ask an owner to open Billing."}</>);
  else if (sub?.status === "trialing" && sub.trialEndsAt) { const days = Math.max(0, Math.ceil((new Date(sub.trialEndsAt).getTime() - Date.now()) / 86_400_000)); banner = strip("border-info-line bg-info-bg text-info-fg", <>Free trial: <b>{days} day{days === 1 ? "" : "s"}</b> left. {billing ? <Link href="/app/billing">Choose a plan</Link> : null}</>); }
  else if (sub && (sub.status === "past_due" || sub.status === "grace")) banner = strip("border-warn-line bg-warn-bg text-warn-fg", <>Your last renewal payment failed. Full access continues until {sub.graceEndsAt ? new Date(sub.graceEndsAt).toLocaleDateString("en-GB") : "the grace period ends"}. {billing ? <Link href="/app/billing">Pay now</Link> : null}</>);
  const news = d.news.map((n) => <div key={n.id} role="note" className="border-t border-info-line bg-info-bg px-4 py-2 text-sm text-info-fg"><b>{n.title}.</b> {n.body}</div>); banner = <>{banner}{news}</>;
  return (<AppShell nav={items} workspace={w.name} role={a.membership.roleName} userName={a.user.fullName} unread={d.unread} switchable={d.ws > 1} banner={banner} signOut={<form action={signOut}><Button type="submit" variant="ghost" size="sm">Sign out</Button></form>}>{children}</AppShell>);
}
