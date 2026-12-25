import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { SiteFooter, SiteHeader } from "@/components/site";
export const metadata: Metadata = { title: "System status" };
export default async function StatusPage() {
  const { data, error } = await (await createClient()).from("incidents").select("id,title,status,created_at,resolved_at,incident_updates(status,message,at)").order("created_at", { ascending: false }).limit(20), open = (data ?? []).filter((i: any) => i.status !== "resolved"), t = (s: string) => `${s.slice(0, 16).replace("T", " ")} UTC`;
  return <><SiteHeader /><main id="main" className="mx-auto max-w-2xl px-4 py-14"><h1 className="text-3xl font-semibold tracking-tight">System status</h1><p className={`card mt-6 p-4 font-medium ${error || open.length ? "text-warn" : "text-ok"}`}>{error ? "We cannot reach our systems right now." : open.length ? "We are working on a problem." : "No known problems."}</p>{(data ?? []).map((i: any) => <section key={i.id} className="mt-6"><h2 className="font-semibold">{i.title} <span className="text-sm font-normal text-muted">({i.status})</span></h2><ul className="mt-1 space-y-1 text-sm">{i.incident_updates.sort((a: any, b: any) => b.at.localeCompare(a.at)).map((u: any, k: number) => <li key={k}><span className="text-muted">{t(u.at)}, {u.status}:</span> {u.message}</li>)}</ul></section>)}</main><SiteFooter /></>;
}
