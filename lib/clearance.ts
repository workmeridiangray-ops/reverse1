import type { Tx } from "./db"; import { duesFor } from "./fees";
/** Facts for a leaving/completing student: money, library, hostel. Used by clearance and by the withdrawal close-out. */
export async function clearanceFacts(tx: Tx, studentId: string) {
  const dues = await duesFor(tx, studentId); const blockers: string[] = []; if (dues > 0) blockers.push(`Outstanding fees ₹${(dues / 100).toLocaleString("en-IN")}.`);
  const l = (await tx.one<{ n: number }>("select count(*)::int n from library_loans where student_id=$1 and (returned_on is null or (fine_minor>0 and not fine_paid))", [studentId])).n; if (l) blockers.push(`${l} library item(s) or fine(s) not cleared.`);
  if ((await tx.one<{ n: number }>("select count(*)::int n from hostel_allocations where student_id=$1 and status='approved'", [studentId])).n) blockers.push("Hostel room not vacated.");
  return { dues, blockers };
}
