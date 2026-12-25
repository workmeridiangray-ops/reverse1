import { NextResponse } from "next/server"; import { dbCtx, getAuth, type TenantAuth } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { readStored } from "@/lib/files";
export const dynamic = "force-dynamic";
const NEED: Record<string, string[]> = { application: ["admissions.read"], student: ["students.read"] };
/** Learning files: resources belong to a section (owner_id = section id); submissions to an assignment. Access follows teaching/enrolment, not just a permission. */
async function learningAccess(tx: import("@/lib/db").Tx, t: TenantAuth, kind: string, ownerId: string): Promise<boolean> {
  const p = t.membership.permissions; const sid = kind === "resource" ? ownerId : (await tx.maybe<{ section_id: string }>("select section_id from assignments where id=$1", [ownerId]))?.section_id; if (!sid) return false;
  const teaches = await tx.maybe("select 1 from sections where id=$1 and (faculty_membership_id=$2 or $3)", [sid, t.membership.id, p.includes("registration.manage")]); if (teaches && (p.includes("assignments.manage") || p.includes("registration.manage"))) return true;
  if (kind === "resource" && t.membership.studentId) return !!(await tx.maybe("select 1 from registrations where section_id=$1 and student_id=$2 and status in ('enrolled','pending_approval')", [sid, t.membership.studentId]));
  return false;
}
/** Authorised download: RLS hides other tenants' files, then the caller's permission for this kind of file is checked. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await getAuth(); if (!a?.workspace || !a.membership) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const { id } = await params; if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 }); const t = a as TenantAuth;
  const f = await run(dbCtx(t), (tx) => tx.maybe<{ name: string; mime: string; owner_kind: string; owner_id: string; restricted: boolean; uploaded_by: string | null }>("select name, mime, owner_kind, owner_id, restricted, uploaded_by from files where id=$1 and deleted_at is null and scan_status='clean'", [id]));
  if (!f) return NextResponse.json({ error: "not found" }, { status: 404 });
  const perms = t.membership.permissions; const own = f.uploaded_by === t.user.id || (f.owner_kind === "student" && f.owner_id === t.membership.studentId);
  const learn = ["resource", "submission"].includes(f.owner_kind) ? await run(dbCtx(t), (tx) => learningAccess(tx, t, f.owner_kind, f.owner_id)) : false;
  if (!(own || learn || (NEED[f.owner_kind] ?? []).some((p) => perms.includes(p))) || (f.restricted && !own && !perms.includes("students.sensitive"))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return new NextResponse(new Uint8Array(await readStored(t.workspace.id, id)), { headers: { "content-type": f.mime, "content-disposition": `attachment; filename="${encodeURIComponent(f.name)}"`, "x-content-type-options": "nosniff", "cache-control": "private, no-store" } });
}
