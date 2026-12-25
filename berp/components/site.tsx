import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
export function SiteHeader() {
  return (
    <header className="border-b border-line bg-surface"><div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-2 px-4 py-3"><Link href="/" className="text-lg font-semibold tracking-tight">BERP</Link>
      <nav aria-label="Main" className="flex flex-wrap items-center gap-1 text-sm">{[["/features", "Features"], ["/solutions", "Solutions"], ["/pricing", "Pricing"], ["/contact", "Contact"]].map(([h, l]) => <Link key={h} className="btn border-transparent" href={h!}>{l}</Link>)}<Link className="btn" href="/login">Sign in</Link><Link className="btn btn-primary" href="/signup">Start trial</Link></nav></div></header>
  );
}
export const POLICY: Record<string, string> = { terms: "Terms of service", privacy: "Privacy policy", refunds: "Refund policy", dpa: "Data processing agreement" };
export async function SiteFooter() {
  const { data } = await (await createClient()).from("policy_pages").select("slug");
  return <footer className="mx-auto flex max-w-page flex-wrap gap-4 px-4 py-10 text-sm text-muted"><span>© BERP. Prices in INR, exclusive of applicable taxes.</span><Link className="underline" href="/status">System status</Link>{(data ?? []).map((p: any) => <Link key={p.slug} className="underline" href={`/policies/${p.slug}`}>{POLICY[p.slug]}</Link>)}</footer>;
}
