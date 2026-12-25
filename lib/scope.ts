import type { TenantAuth } from "./auth/session";
/** SQL fragment restricting a `students s` query to the caller's scope (everyone with a records role; department; or own sections/advisees). */
export function studentScope(a: TenantAuth, params: unknown[]): string {
  const p = a.membership.permissions;
  if (["students.write", "requests.manage", "fees.read", "exams.manage", "results.approve", "admissions.write", "registration.manage"].some((x) => p.includes(x))) return "true";
  if (a.membership.departmentId) { params.push(a.membership.departmentId); return `exists (select 1 from enrolments e join programmes pr on pr.id=e.programme_id where e.student_id=s.id and pr.department_id=$${params.length})`; }
  params.push(a.membership.id);
  return `(exists (select 1 from registrations r join sections sec on sec.id=r.section_id where r.student_id=s.id and sec.faculty_membership_id=$${params.length} and r.status in ('enrolled','pending_approval')) or s.adviser_membership_id=$${params.length})`;
}
