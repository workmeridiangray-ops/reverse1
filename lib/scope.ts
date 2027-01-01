import type { TenantAuth } from "./auth/session"; import type { Perm } from "./perm"; import type { Tx } from "./db";
const WIDE: Perm[] = ["students.write", "requests.manage", "fees.read", "exams.manage", "results.approve", "admissions.write", "registration.manage", "campus.manage"];
/** True for people whose job covers every department (registrar, finance, exams, admissions, campus). Campus limits still apply to them, in the database. */
export const institutionWide = (a: TenantAuth) => WIDE.some((x) => a.membership.permissions.includes(x));
/** SQL fragment restricting a `students s` query to the caller's scope (everyone with a records role; department; or own sections/advisees). */
export function studentScope(a: TenantAuth, params: unknown[]): string {
  if (institutionWide(a)) return "true";
  if (a.membership.departmentId) { params.push(a.membership.departmentId); return `exists (select 1 from enrolments e join programmes pr on pr.id=e.programme_id where e.student_id=s.id and pr.department_id=$${params.length})`; }
  params.push(a.membership.id);
  return `(exists (select 1 from registrations r join sections sec on sec.id=r.section_id where r.student_id=s.id and sec.faculty_membership_id=$${params.length} and r.status in ('enrolled','pending_approval')) or s.adviser_membership_id=$${params.length})`;
}
/** May this person open this student's record? */
export async function canSeeStudent(a: TenantAuth, tx: Tx, studentId: string) { const p: unknown[] = [studentId]; return !!(await tx.maybe(`select 1 from students s where s.id=$1 and ${studentScope(a, p)}`, p)); }
