"use server";
import { z } from "zod"; import { tenantAction, zs } from "./action"; import { UserError } from "./errors"; import { transcriptData } from "./assessment"; import { duesFor } from "./fees"; import { notifyUser } from "./notify";
/** Facts the review is based on — computed from published results only, never typed in. */
export async function academicStanding(tx: import("./db").Tx, studentId: string) {
  const t = await transcriptData(tx, studentId); const blockers: string[] = [];
  const open = t.rows.filter((r) => ["fail", "incomplete", "withheld", "absent"].includes(r.outcome)); const failed = open.filter((r) => r.outcome === "fail" || r.outcome === "absent").map((r) => r.code); const pending = open.filter((r) => ["incomplete", "withheld"].includes(r.outcome)).map((r) => r.code);
  const passed = new Set(t.rows.filter((r) => r.outcome === "pass").map((r) => r.code)); const backlogs = [...new Set(failed)].filter((c) => !passed.has(c));
  return { cgpa: t.cgpa, credits: t.credits, backlogs, pending, rows: t.rows.length, blockers };
}
export const decideProgression = tenantAction({ perm: ["progression.decide"], schema: z.object({ student_id: zs.uuid, term_id: zs.uuid, decision: z.enum(["promote", "hold", "repeat_term", "detain"]), reason: zs.opt(500) }), handler: async ({ a, tx, input, audit }) => {
  const st = await academicStanding(tx, input.student_id);
  if (input.decision === "promote" && st.pending.length) throw new UserError(`Cannot promote: results are incomplete or withheld for ${st.pending.join(", ")}.`, { decision: "Pending results." });
  if (input.decision !== "promote" && (input.reason ?? "").length < 5) throw new UserError("Give a reason (at least 5 characters) for a hold, repeat or detention.", { reason: "Required." });
  if (input.decision === "promote" && st.backlogs.length && (input.reason ?? "").length < 5) throw new UserError(`This student has backlogs in ${st.backlogs.join(", ")}. Promote with a reason, or choose hold/repeat.`, { reason: "Required when backlogs exist." });
  await tx.exec("insert into progression_decisions(tenant_id, student_id, term_id, decision, reason, decided_by) values ($1,$2,$3,$4,$5,$6) on conflict (student_id, term_id) do update set decision=excluded.decision, reason=excluded.reason, decided_by=excluded.decided_by, created_at=now()", [a.workspace.id, input.student_id, input.term_id, input.decision, input.reason ?? null, a.user.id]);
  const u = await tx.maybe<{ user_id: string }>("select user_id from memberships where student_id=$1 and status='active'", [input.student_id]); if (u) await notifyUser(tx, a.workspace.id, u.user_id, `Progression decision: ${input.decision.replace("_", " ")}`, input.reason, "/app/portal");
  await audit("progression.decided", "student", input.student_id, { term: input.term_id, decision: input.decision }, input.reason); return { message: "Decision recorded." }; } });
export async function graduationBlockers(tx: import("./db").Tx, studentId: string, enrolmentId: string) {
  const e = await tx.one<{ credits_required: number }>("select p.credits_required from enrolments e join programmes p on p.id=e.programme_id where e.id=$1", [enrolmentId]); const st = await academicStanding(tx, studentId); const b: string[] = [];
  if (st.credits < e.credits_required) b.push(`Credits earned ${st.credits} of ${e.credits_required} required.`); if (st.backlogs.length) b.push(`Backlogs: ${st.backlogs.join(", ")}.`); if (st.pending.length) b.push(`Pending or withheld results: ${st.pending.join(", ")}.`);
  const dues = await duesFor(tx, studentId); if (dues > 0) b.push(`Outstanding fees ₹${(dues / 100).toLocaleString("en-IN")}.`);
  const loans = (await tx.one<{ n: number }>("select count(*)::int n from library_loans where student_id=$1 and (returned_on is null or (fine_minor>0 and not fine_paid))", [studentId])).n; if (loans) b.push(`${loans} library item(s) or fine(s) not cleared.`);
  const hostel = (await tx.one<{ n: number }>("select count(*)::int n from hostel_allocations where student_id=$1 and status='approved'", [studentId])).n; if (hostel) b.push("Hostel room not vacated.");
  return { blockers: b, cgpa: st.cgpa, credits: st.credits };
}
/** Step 1 — registrar opens a review; the system records facts and blockers. */
export const openGraduationReview = tenantAction({ perm: ["progression.decide"], schema: z.object({ student_id: zs.uuid }), handler: async ({ a, tx, input, audit }) => {
  const en = await tx.maybe<{ id: string }>("select id from enrolments where student_id=$1 and status='active' order by starts_on desc limit 1", [input.student_id]); if (!en) throw new UserError("This student has no active enrolment.");
  const g = await graduationBlockers(tx, input.student_id, en.id);
  await tx.exec("insert into graduations(tenant_id, student_id, enrolment_id, status, cgpa, credits_earned, blockers) values ($1,$2,$3,$4,$5,$6,$7) on conflict (student_id, enrolment_id) do update set cgpa=excluded.cgpa, credits_earned=excluded.credits_earned, blockers=excluded.blockers, status=case when graduations.status='awarded' then 'awarded' when jsonb_array_length(excluded.blockers)>0 then 'blocked' else 'review' end", [a.workspace.id, input.student_id, en.id, g.blockers.length ? "blocked" : "review", g.cgpa, g.credits, JSON.stringify(g.blockers)]);
  await audit("graduation.review_opened", "student", input.student_id, { blockers: g.blockers }); return { message: g.blockers.length ? `Review opened with ${g.blockers.length} blocker(s).` : "Review opened: no blockers." }; } });
/** Step 2 — a DIFFERENT person approves; blockers are re-evaluated at that moment, never trusted from the earlier snapshot. */
export const approveGraduation = tenantAction({ perm: ["results.approve"], schema: z.object({ id: zs.uuid }), handler: async ({ a, tx, input, audit }) => {
  const g = await tx.maybe<{ student_id: string; enrolment_id: string; status: string; opened_by: string | null }>("select g.student_id, g.enrolment_id, g.status, (select actor_id from audit_log where entity_id=g.student_id::text and action='graduation.review_opened' order by at desc limit 1)::text as opened_by from graduations g where g.id=$1 for update", [input.id]); if (!g) throw new UserError("Review not found.");
  if (g.opened_by === a.user.id) throw new UserError("A different person must approve a graduation review you opened.");
  if (g.status === "awarded") throw new UserError("Already awarded."); const f = await graduationBlockers(tx, g.student_id, g.enrolment_id); if (f.blockers.length) { await tx.exec("update graduations set status='blocked', blockers=$2 where id=$1", [input.id, JSON.stringify(f.blockers)]); throw new UserError(`Cannot approve: ${f.blockers.join(" ")}`); }
  await tx.exec("update graduations set status='approved', approved_by=$2, decided_at=now(), cgpa=$3, credits_earned=$4, blockers='[]' where id=$1", [input.id, a.user.id, f.cgpa, f.credits]); await audit("graduation.approved", "student", g.student_id); return { message: "Approved. Award the degree to complete graduation." }; } });
/** Step 3 — award: assigns a reference, closes the enrolment and marks the student graduated (releasing hostel/transport). */
export const awardGraduation = tenantAction({ perm: ["results.approve"], schema: z.object({ id: zs.uuid }), handler: async ({ a, tx, input, audit }) => {
  const g = await tx.maybe<{ student_id: string; enrolment_id: string; status: string }>("select student_id, enrolment_id, status from graduations where id=$1 for update", [input.id]); if (!g || g.status !== "approved") throw new UserError("Only an approved review can be awarded.");
  const ref = `AWD-${new Date().getFullYear()}-${(await tx.one<{ n: number }>("select count(*)::int + 1 as n from graduations where status='awarded'")).n.toString().padStart(5, "0")}`;
  await tx.exec("update graduations set status='awarded', award_reference=$2, decided_at=now() where id=$1", [input.id, ref]); await tx.exec("update students set status='graduated' where id=$1", [g.student_id]); await tx.exec("update enrolments set status='graduated', ends_on=current_date where id=$1", [g.enrolment_id]); await tx.exec("delete from transport_assignments where student_id=$1", [g.student_id]);
  await audit("graduation.awarded", "student", g.student_id, { ref }); return { message: `Awarded — reference ${ref}.` }; } });
