import type { TenantAuth } from "./auth/session"; import type { Tx } from "./db"; import { ForbiddenError } from "./errors";
/** What a person may do with a section: run it (registrar, timetable office), oversee it (head of its department), teach it (its teacher), cover it (a substitute this week), or nothing. */
export type SectionRole = "manage" | "oversee" | "teach" | "cover" | null;
export async function sectionRole(a: TenantAuth, tx: Tx, sectionId: string): Promise<SectionRole> {
  const p = a.membership.permissions; const s = await tx.maybe<{ teacher: string | null; dept: string; cover: boolean }>("select s.faculty_membership_id as teacher, c.department_id as dept, exists (select 1 from class_sessions cs where cs.section_id=s.id and cs.substitute_membership_id=$2 and cs.held_on between current_date - 3 and current_date + 1) as cover from sections s join offerings o on o.id=s.offering_id join courses c on c.id=o.course_id where s.id=$1", [sectionId, a.membership.id]);
  if (!s) return null; if (p.includes("registration.manage") || p.includes("timetable.manage")) return "manage";
  if (a.membership.departmentId === s.dept && (p.includes("attendance.correct") || p.includes("reports.read"))) return "oversee";
  return s.teacher === a.membership.id ? "teach" : s.cover ? "cover" : null;
}
export async function assertSection(a: TenantAuth, tx: Tx, sectionId: string, allowed: SectionRole[] = ["manage", "oversee", "teach", "cover"]) {
  const r = await sectionRole(a, tx, sectionId); if (!r || !allowed.includes(r)) throw new ForbiddenError("Only the assigned teacher, the head of this department or the registrar's office can do this for this section."); return r;
}
