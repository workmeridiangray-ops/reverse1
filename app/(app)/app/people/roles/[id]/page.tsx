import { notFound } from "next/navigation"; import { ActionForm } from "@/components/ui/Form"; import { TextAreaField, TextField } from "@/components/ui/Field"; import { Card, PageHeader } from "@/components/ui/Layout"; import { SubmitButton } from "@/components/ui/SubmitButton";
import { dbCtx, requireTenant } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { PERMISSIONS, SENSITIVE_PERMS, type Perm } from "@/lib/perm"; import { saveRole } from "@/lib/people-actions";
export const dynamic = "force-dynamic";
export default async function RoleEditor({ params }: { params: Promise<{ id: string }> }) {
  const a = await requireTenant("roles.manage"); const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const r = await run(dbCtx(a), (tx) => tx.maybe<{ id: string; name: string; permissions: string[] }>("select id, name, permissions from roles where id=$1", [id])); if (!r) notFound();
  return (<><PageHeader title={`Role: ${r.name}`} back={{ href: "/app/people?tab=roles", label: "Roles" }} description="Tick what members of this role may do. Sensitive permissions are highlighted; every change needs a reason and is audited." />
    <Card><ActionForm action={saveRole} className="space-y-5"><input type="hidden" name="id" value={r.id} /><TextField label="Role name" name="name" defaultValue={r.name} />
      <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 font-semibold">Permissions</legend>{(Object.keys(PERMISSIONS) as Perm[]).map((p) => (<label key={p} className={`flex items-start gap-3 rounded border p-3 ${SENSITIVE_PERMS.includes(p) ? "border-warn-line bg-warn-bg" : "border-line"}`}><input type="checkbox" name="perm" value={p} defaultChecked={r.permissions.includes(p)} className="mt-1 h-5 w-5 accent-brand-700" /><span><span className="block font-semibold">{PERMISSIONS[p]}{SENSITIVE_PERMS.includes(p) ? " — sensitive" : ""}</span><span className="font-mono text-caption text-ink-500">{p}</span></span></label>))}</fieldset>
      <TextAreaField label="Reason for this change" name="reason" /><SubmitButton>Save role</SubmitButton></ActionForm></Card></>);
}
