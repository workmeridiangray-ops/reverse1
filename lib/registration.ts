import type { Tx } from "./db"; import { UserError } from "./errors"; import { checkRegistration } from "./rules/grades"; import { overlaps } from "./rules/time"; import { notifyUser } from "./notify";
export interface Section { id: string; term_id: string; course_id: string; enrolled: number; capacity: number; status: string; term_status: string; add_drop_closes: string | null }
export interface RegCheck { blocking: string[]; warnings: string[]; seatsLeft: number; capacity: number; credits: number; courseCode: string; section: Section }
/** Explain eligibility + seat availability without changing anything (basket view and the register action share it). */
export async function evaluate(tx: Tx, studentId: string, sectionId: string, opts: { lock?: boolean } = {}): Promise<RegCheck> {
  const sec = await tx.maybe<Section & { credits: number; code: string }>(`select s.id, o.term_id, o.course_id, s.enrolled, s.capacity, s.status, t.status as term_status, t.add_drop_closes, c.credits, c.code from sections s join offerings o on o.id=s.offering_id join terms t on t.id=o.term_id join courses c on c.id=o.course_id where s.id=$1 ${opts.lock ? "for update of s" : ""}`, [sectionId]);
  if (!sec) throw new UserError("Section not found."); const blocking: string[] = [];
  if (sec.status !== "open") blocking.push("This section is closed for registration."); if (!["registration", "running"].includes(sec.term_status)) blocking.push("Registration is not open for this term.");
  if (sec.add_drop_closes && sec.add_drop_closes < new Date().toISOString().slice(0, 10)) blocking.push("The add/drop window for this term has closed.");
  const stu = await tx.maybe<{ status: string; batch_id: string | null }>("select s.status, e.batch_id from students s left join enrolments e on e.student_id=s.id and e.status='active' where s.id=$1", [studentId]);
  const base = { seatsLeft: Math.max(0, sec.capacity - sec.enrolled), capacity: sec.capacity, credits: sec.credits, courseCode: sec.code, section: sec };
  if (!stu || stu.status !== "active" || !stu.batch_id) return { blocking: [...blocking, "The student is not in an active enrolment."], warnings: [], ...base };
  const reg = await tx.one<{ min_credits_per_term: number; max_credits_per_term: number }>("select r.min_credits_per_term, r.max_credits_per_term from batches b join regulations r on r.id=b.regulation_id where b.id=$1", [stu.batch_id]);
  const live = (await tx.one<{ c: number }>("select coalesce(sum(credits),0)::int as c from registrations where student_id=$1 and term_id=$2 and status in ('enrolled','pending_approval')", [studentId, sec.term_id])).c;
  const prereq = await tx.q<{ code: string; passed: boolean }>(`select p.code, exists (select 1 from results r where r.student_id=$1 and r.course_id=p.id and r.outcome='pass' and r.state='published') as passed from course_prerequisites cp join courses p on p.id=cp.prerequisite_id where cp.course_id=$2`, [studentId, sec.course_id]);
  const hist = (await tx.one<{ passed: boolean }>("select exists (select 1 from results where student_id=$1 and course_id=$2 and outcome='pass' and state='published') as passed", [studentId, sec.course_id])).passed;
  const chk = checkRegistration({ currentCredits: live, addCredits: sec.credits, minCredits: reg.min_credits_per_term, maxCredits: reg.max_credits_per_term, missingPrereqs: prereq.filter((p) => !p.passed).map((p) => p.code), alreadyPassed: hist, repeatAllowed: false }); blocking.push(...chk.blocking);
  if (await tx.maybe("select 1 from registrations where student_id=$1 and term_id=$2 and course_id=$3 and status in ('enrolled','pending_approval','waitlisted')", [studentId, sec.term_id, sec.course_id])) blocking.push("Already registered or waitlisted for this course this term.");
  const mine = await tx.q<{ weekday: number; starts: string; ends: string; code: string }>(`select ts.weekday, ts.starts, ts.ends, c.code from registrations r join timetable_slots ts on ts.section_id=r.section_id join sections s on s.id=r.section_id join offerings o on o.id=s.offering_id join courses c on c.id=o.course_id where r.student_id=$1 and r.term_id=$2 and r.status in ('enrolled','pending_approval')`, [studentId, sec.term_id]);
  for (const t of await tx.q<{ weekday: number; starts: string; ends: string }>("select weekday, starts, ends from timetable_slots where section_id=$1", [sectionId])) for (const m of mine) if (t.weekday === m.weekday && overlaps(t, m)) blocking.push(`Timetable clash with ${m.code} (${m.starts}–${m.ends}).`);
  return { blocking: [...new Set(blocking)], warnings: chk.warnings, ...base };
}
/** Atomically register: the section row is locked, so two students cannot take the last seat. */
export async function register(tx: Tx, o: { tenantId: string; studentId: string; sectionId: string; actorUserId: string; self: boolean; overrideReason?: string }) {
  const ev = await evaluate(tx, o.studentId, o.sectionId, { lock: true });
  if (ev.blocking.length && !o.overrideReason) throw new UserError(ev.blocking.join(" "));
  if (ev.blocking.length && o.overrideReason && ev.blocking.some((b) => /closed|not in an active|Already registered/.test(b))) throw new UserError("These blocks cannot be overridden: " + ev.blocking.join(" "));
  const s = ev.section; const adviser = await tx.maybe<{ adviser_membership_id: string | null }>("select adviser_membership_id from students where id=$1", [o.studentId]);
  const term = await tx.one<{ starts_on: string }>("select starts_on from terms where id=$1", [s.term_id]); const today = new Date().toISOString().slice(0, 10); const late = today > term.starts_on ? today : null;
  const prior = (await tx.one<{ failed: boolean }>("select exists (select 1 from results where student_id=$1 and course_id=$2 and outcome='fail' and state='published') as failed", [o.studentId, s.course_id])).failed;
  let status: "enrolled" | "pending_approval" | "waitlisted"; let pos: number | null = null;
  if (s.enrolled >= s.capacity) { status = "waitlisted"; pos = (await tx.one<{ p: number }>("select coalesce(max(waitlist_position),0)::int + 1 as p from registrations where section_id=$1 and status='waitlisted'", [o.sectionId])).p; }
  else { status = o.self && adviser?.adviser_membership_id ? "pending_approval" : "enrolled"; await tx.exec("update sections set enrolled=enrolled+1 where id=$1", [o.sectionId]); } // pending approvals hold a seat
  const r = await tx.one<{ id: string }>(`insert into registrations(tenant_id, student_id, section_id, term_id, course_id, status, waitlist_position, credits, is_repeat, override_by, override_reason, late_enrolled_on, approved_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
    [o.tenantId, o.studentId, o.sectionId, s.term_id, s.course_id, status, pos, ev.credits, prior, o.overrideReason ? o.actorUserId : null, o.overrideReason ?? null, late, status === "enrolled" ? o.actorUserId : null]);
  if (status === "pending_approval" && adviser?.adviser_membership_id) { const au = await tx.maybe<{ user_id: string }>("select user_id from memberships where id=$1", [adviser.adviser_membership_id]); if (au) await notifyUser(tx, o.tenantId, au.user_id, "Registration awaiting your approval", ev.courseCode, "/app/teaching/approvals"); }
  return { id: r.id, status, waitlistPosition: pos };
}
/** Free the seat held by a registration and promote the first still-eligible waitlisted student. */
export async function release(tx: Tx, tenantId: string, registrationId: string, newStatus: "dropped" | "withdrawn" | "rejected", reason?: string) {
  const r = await tx.maybe<{ section_id: string; status: string }>("select section_id, status from registrations where id=$1 for update", [registrationId]); if (!r || !["enrolled", "pending_approval", "waitlisted"].includes(r.status)) throw new UserError("This registration is not active.");
  await tx.exec("select 1 from sections where id=$1 for update", [r.section_id]);
  await tx.exec("update registrations set status=$2, dropped_on=current_date, reason=$3, waitlist_position=null where id=$1", [registrationId, newStatus, reason ?? null]);
  if (r.status !== "waitlisted") {
    await tx.exec("update sections set enrolled=greatest(0, enrolled-1) where id=$1", [r.section_id]);
    for (;;) {
      const sec = await tx.one<{ enrolled: number; capacity: number }>("select enrolled, capacity from sections where id=$1", [r.section_id]); if (sec.enrolled >= sec.capacity) break;
      const next = await tx.maybe<{ id: string; student_id: string }>("select id, student_id from registrations where section_id=$1 and status='waitlisted' order by waitlist_position limit 1 for update", [r.section_id]); if (!next) break;
      const ev = await evaluate(tx, next.student_id, r.section_id).catch(() => null); const onlyDup = ev?.blocking.every((b) => /Already registered/.test(b));
      if (ev && ev.blocking.length && !onlyDup) { await tx.exec("update registrations set status='rejected', reason=$2, waitlist_position=null where id=$1", [next.id, "Removed from waitlist: " + ev.blocking.join(" ")]); continue; }
      await tx.exec("update registrations set status='enrolled', waitlist_position=null where id=$1", [next.id]); await tx.exec("update sections set enrolled=enrolled+1 where id=$1", [r.section_id]);
      const u = await tx.maybe<{ user_id: string }>("select user_id from memberships where student_id=$1 and status='active'", [next.student_id]); if (u) await notifyUser(tx, tenantId, u.user_id, "You have a seat", "A seat opened up and you were moved off the waitlist.", "/app/portal/register");
    }
    await tx.exec(`with ranked as (select id, row_number() over (order by waitlist_position) rn from registrations where section_id=$1 and status='waitlisted') update registrations r set waitlist_position=ranked.rn from ranked where r.id=ranked.id`, [r.section_id]);
  }
}
