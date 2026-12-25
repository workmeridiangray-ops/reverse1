import type { Tx } from "./db"; import { attendancePct } from "./rules/grades";
/** Attendance % per registered student using the cohort regulation's rules (late = present; cancelled classes and excused sessions excluded). */
export async function sectionAttendance(tx: Tx, sectionId: string) {
  const regs = await tx.q<{ student_id: string; name: string; no: string; from: string | null }>("select r.student_id, s.full_name as name, s.student_no as no, r.late_enrolled_on as \"from\" from registrations r join students s on s.id=r.student_id where r.section_id=$1 and r.status='enrolled' order by s.full_name", [sectionId]);
  const rows = await tx.q<{ student_id: string; status: "present" | "absent" | "late" | "excused"; held: boolean; on: string }>("select at.student_id, at.status, (cs.status='held') as held, cs.held_on as \"on\" from attendance at join class_sessions cs on cs.id=at.session_id where cs.section_id=$1", [sectionId]);
  const min = (await tx.maybe<{ m: number }>("select min(rg.attendance_min_pct)::float as m from registrations r join enrolments e on e.student_id=r.student_id and e.status='active' join batches b on b.id=e.batch_id join regulations rg on rg.id=b.regulation_id where r.section_id=$1", [sectionId]))?.m ?? 75;
  return { min, rows: regs.map((r) => ({ ...r, ...attendancePct(rows.filter((x) => x.student_id === r.student_id), r.from) })) };
}
