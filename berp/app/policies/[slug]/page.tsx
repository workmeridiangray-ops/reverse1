import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { POLICY, SiteFooter, SiteHeader } from "@/components/site";
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { return { title: POLICY[(await params).slug] ?? "Policy" }; }
export default async function Policy({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, { data } = await (await createClient()).from("policy_pages").select("*").eq("slug", slug).maybeSingle(); if (!data) notFound();
  return <><SiteHeader /><main id="main" className="mx-auto max-w-prose px-4 py-14"><h1 className="text-3xl font-semibold tracking-tight">{POLICY[slug]}</h1><p className="mt-1 text-sm text-muted">Last updated {String(data.published_at).slice(0, 10)}</p><div className="mt-6 whitespace-pre-line">{data.body}</div></main><SiteFooter /></>;
}
