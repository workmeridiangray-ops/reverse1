import { NextResponse } from "next/server"; import { dbCtx, getAuth, type TenantAuth } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { readStored } from "@/lib/files";
export const dynamic = "force-dynamic";
const NEED: Record<string, string[]> = { application: ["admissions.read"], student: ["students.read"] };
/** Authorised download: RLS hides other tenants' files, then the caller's permission for this kind of file is checked. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await getAuth(); if (!a?.workspace || !a.membership) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 }); const t = a as TenantAuth;
  const f = await run(dbCtx(t), (tx) => tx.maybe<{ name: string; mime: string; owner_kind: string; owner_id: string; restricted: boolean; uploaded_by: string | null }>("select name, mime, owner_kind, owner_id, restricted, uploaded_by from files where id=$1 and deleted_at is null and scan_status='clean'", [id]));
  if (!f) return NextResponse.json({ error: "not found" }, { status: 404 });
  const perms = t.membership.permissions; const own = f.uploaded_by === t.user.id || (f.owner_kind === "student" && f.owner_id === t.membership.studentId);
  if (!(own || (NEED[f.owner_kind] ?? []).some((p) => perms.includes(p))) || (f.restricted && !own && !perms.includes("students.sensitive"))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return new NextResponse(new Uint8Array(await readStored(t.workspace.id, id)), { headers: { "content-type": f.mime, "content-disposition": `attachment; filename="${encodeURIComponent(f.name)}"`, "x-content-type-options": "nosniff", "cache-control": "private, no-store" } });
}
