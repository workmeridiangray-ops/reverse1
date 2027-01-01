import { NextResponse } from "next/server"; import { dbCtx, getAuth, type TenantAuth } from "@/lib/auth/session"; import { run } from "@/lib/db"; import { readStored } from "@/lib/files";
export const dynamic = "force-dynamic";
/** The current workspace's logo, for its members only. The image was checked when it was uploaded (PNG or JPG content). */
export async function GET() {
  const a = await getAuth(); if (!a?.workspace || !a.membership) return NextResponse.json({ error: "unauthorised" }, { status: 401 }); const t = a as TenantAuth;
  const f = await run(dbCtx(t), (tx) => tx.maybe<{ id: string; mime: string }>("select f.id, f.mime from tenants t join files f on f.id=t.logo_file_id and f.owner_kind='brand' where t.id=$1", [t.workspace.id])); if (!f || !["image/png", "image/jpeg"].includes(f.mime)) return NextResponse.json({ error: "not found" }, { status: 404 });
  try { return new NextResponse(new Uint8Array(await readStored(t.workspace.id, f.id)), { headers: { "content-type": f.mime, "x-content-type-options": "nosniff", "cache-control": "private, max-age=3600", vary: "cookie" } }); } catch { return NextResponse.json({ error: "not found" }, { status: 404 }); }
}
