import { redirect } from "next/navigation"; import { requireTenant, type TenantAuth } from "./auth/session";
/** The student a portal session may see: the student themselves, or a guardian's authorised ward. Everything else is refused. */
export async function portalAuth(): Promise<{ a: TenantAuth; studentId: string; readOnly: boolean }> {
  const a = await requireTenant(); const p = a.membership.permissions; const sid = p.includes("portal.student") ? a.membership.studentId : p.includes("portal.guardian") ? a.membership.guardianOf : null;
  if (!sid) redirect("/app"); return { a, studentId: sid, readOnly: !p.includes("portal.student") };
}
