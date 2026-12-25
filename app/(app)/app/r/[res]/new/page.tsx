import { notFound, redirect } from "next/navigation"; import { ResourceForm } from "@/components/resource/ResourceForm"; import { Card, PageHeader } from "@/components/ui/Layout";
import { dbCtx, requireTenant } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { refOptions } from "@/lib/resource-ops"; import { RESOURCE_BY_KEY } from "@/lib/resources";
export const dynamic = "force-dynamic";
export default async function NewResource({ params }: { params: Promise<{ res: string }> }) {
  const res = RESOURCE_BY_KEY[(await params).res]; if (!res) notFound(); const a = await requireTenant(...res.write); if (a.workspace.mode !== "ok") redirect(`/app/r/${res.key}`);
  const refs = await run(dbCtx(a), async (tx) => Object.fromEntries(await Promise.all(res.fields.filter((f) => f.type === "ref").map(async (f) => [f.name, await refOptions(tx, f)] as const))));
  return (<><PageHeader title={`New ${res.title.toLowerCase()}`} back={{ href: `/app/r/${res.key}`, label: res.plural }} description={res.blurb} /><Card><ResourceForm res={res} refs={refs} /></Card></>);
}
