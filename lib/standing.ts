import type { Tx } from "./db"; import { transcriptData } from "./assessment"; import { duesFor } from "./fees";
/** Facts the review is based on — computed from published results only, never typed in. */
export async function academicStanding(tx: Tx, studentId: string) {
  const t = await transcriptData(tx, studentId); const blockers: string[] = [];
  const open = t.rows.filter((r) => ["fail", "incomplete", "withheld", "absent"].includes(r.outcome)); const failed = open.filter((r) => r.outcome === "fail" || r.outcome === "absent").map((r) => r.code); const pending = open.filter((r) => ["incomplete", "withheld"].includes(r.outcome)).map((r) => r.code);
  const passed = new Set(t.rows.filter((r) => r.outcome === "pass").map((r) => r.code)); const backlogs = [...new Set(failed)].filter((c) => !passed.has(c));
  return { cgpa: t.cgpa, credits: t.credits, backlogs, pending, rows: t.rows.length, blockers };
}
export async function graduationBlockers(tx: Tx, studentId: string, enrolmentId: string) {
  const e = await tx.one<{ credits_required: number }>("select p.credits_required from enrolments e join programmes p on p.id=e.programme_id where e.id=$1", [enrolmentId]); const st = await academicStanding(tx, studentId); const b: string[] = [];
  if (st.credits < e.credits_required) b.push(`Credits earned ${st.credits} of ${e.credits_required} required.`); if (st.backlogs.length) b.push(`Backlogs: ${st.backlogs.join(", ")}.`); if (st.pending.length) b.push(`Pending or withheld results: ${st.pending.join(", ")}.`);
  const dues = await duesFor(tx, studentId); if (dues > 0) b.push(`Outstanding fees ₹${(dues / 100).toLocaleString("en-IN")}.`);
  const loans = (await tx.one<{ n: number }>("select count(*)::int n from library_loans where student_id=$1 and (returned_on is null or (fine_minor>0 and not fine_paid))", [studentId])).n; if (loans) b.push(`${loans} library item(s) or fine(s) not cleared.`);
  const hostel = (await tx.one<{ n: number }>("select count(*)::int n from hostel_allocations where student_id=$1 and status='approved'", [studentId])).n; if (hostel) b.push("Hostel room not vacated.");
  return { blockers: b, cgpa: st.cgpa, credits: st.credits };
}
