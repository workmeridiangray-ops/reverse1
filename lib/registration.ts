import { acrossCampuses, type Tx } from "./db"; import { UserError } from "./errors"; import { checkRegistration } from "./rules/grades"; import { overlaps, today } from "./rules/time"; import { notifyUser } from "./notify";
/** Blocks that no override can lift. */
const NEVER = /closed|not in an active|Already registered|not open/;
async function askAdviser(tx: Tx, tenantId: string, adviser: string, course: string) { const u = await tx.maybe<{ user_id: string }>("select user_id from memberships where id=$1", [adviser]); if (u) await notifyUser(tx, tenantId, u.user_id, "Registration awaiting your approval", course, "/app/teaching/approvals"); }
export interface Section { id: string; term_id: string; course_id: string; enrolled: number; capacity: number; status: string; term_status: string; add_drop_closes: string | null }
export interface RegCheck { blocking: string[]; warnings: string[]; seatsLeft: number; capacity: number; credits: number; courseCode: string; section: Section }
/** Explain eligibility + seat availability without changing anything (basket view and the register action share it). */
export async function evaluate(tx: Tx, studentId: string, sectionId: string, opts: { lock?: boolean } = {}): Promise<RegCheck> {
  const sec = await tx.maybe<Section & { credits: number; code: string }>(`select s.id, o.term_id, o.course_id, s.enrolled, s.capacity, s.status, t.status as term_status, t.add_drop_closes, c.credits, c.code from sections s join offerings o on o.id=s.offering_id join terms t on t.id=o.term_id join courses c on c.id=o.course_id where s.id=$1 ${opts.lock ? "for update of s" : ""}`, [sectionId]);
  if (!sec) throw new UserError("Section not found."); const blocking: string[] = [];
  if (sec.status !== "open") blocking.push("This section is closed for registration."); if (!["registration", "running"].includes(sec.term_status)) blocking.push("Registration is not open for this term.");
  if (sec.add_drop_closes && sec.add_drop_closes < today()) blocking.push("The add/drop window for this term has closed.");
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
  if (ev.blocking.length && o.overrideReason && ev.blocking.some((b) => NEVER.test(b))) throw new UserError("These blocks cannot be overridden: " + ev.blocking.join(" "));
  const s = ev.section; const adviser = await tx.maybe<{ adviser_membership_id: string | null }>("select adviser_membership_id from students where id=$1", [o.studentId]);
  const term = await tx.one<{ starts_on: string }>("select starts_on from terms where id=$1", [s.term_id]); const late = today() > term.starts_on ? today() : null;
  const prior = (await tx.one<{ failed: boolean }>("select exists (select 1 from results where student_id=$1 and course_id=$2 and outcome='fail' and state='published') as failed", [o.studentId, s.course_id])).failed;
  let status: "enrolled" | "pending_approval" | "waitlisted"; let pos: number | null = null;
  if (s.enrolled >= s.capacity) { status = "waitlisted"; pos = (await acrossCampuses(tx, () => tx.one<{ p: number }>("select coalesce(max(waitlist_position),0)::int + 1 as p from registrations where section_id=$1 and status='waitlisted'", [o.sectionId]))).p; }
  else { status = o.self && adviser?.adviser_membership_id ? "pending_approval" : "enrolled"; await tx.exec("update sections set enrolled=enrolled+1 where id=$1", [o.sectionId]); } // pending approvals hold a seat
  const r = await tx.one<{ id: string }>(`insert into registrations(tenant_id, student_id, section_id, term_id, course_id, status, waitlist_position, credits, is_repeat, override_by, override_reason, late_enrolled_on, approved_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
    [o.tenantId, o.studentId, o.sectionId, s.term_id, s.course_id, status, pos, ev.credits, prior, o.overrideReason ? o.actorUserId : null, o.overrideReason ?? null, late, status === "enrolled" || !o.self ? o.actorUserId : null]);
  if (status === "pending_approval" && adviser?.adviser_membership_id) await askAdviser(tx, o.tenantId, adviser.adviser_membership_id, ev.courseCode);
  return { id: r.id, status, waitlistPosition: pos };
}
/** Tell a student something about their own record, if they have a login. */
export async function notifyStudent(tx: Tx, tenantId: string, studentId: string, title: string, body?: string, link?: string) {
  const u = await tx.maybe<{ user_id: string }>("select user_id from memberships where student_id=$1 and status='active'", [studentId]); if (u) await notifyUser(tx, tenantId, u.user_id, title, body, link);
}
/**
 * Give free seats to the waitlist, in order. Nobody skips a rule by waiting: eligibility is checked again, and a student whose adviser has not
 * approved goes to the adviser (the seat is held) instead of straight in. Does nothing while the section or the add/drop window is closed.
 */
export async function fillSeats(tx: Tx, tenantId: string, sectionId: string) {
  return acrossCampuses(tx, async () => {
    const open = await tx.maybe("select 1 from sections s join offerings o on o.id=s.offering_id join terms t on t.id=o.term_id where s.id=$1 and s.status='open' and t.status in ('registration','running') and (t.add_drop_closes is null or t.add_drop_closes >= current_date)", [sectionId]);
    if (open) for (;;) {
      const sec = await tx.one<{ enrolled: number; capacity: number }>("select enrolled, capacity from sections where id=$1 for update", [sectionId]); if (sec.enrolled >= sec.capacity) break;
      const next = await tx.maybe<{ id: string; student_id: string; approved_by: string | null; override_reason: string | null; adviser: string | null }>("select r.id, r.student_id, r.approved_by, r.override_reason, s.adviser_membership_id as adviser from registrations r join students s on s.id=r.student_id where r.section_id=$1 and r.status='waitlisted' order by r.waitlist_position limit 1 for update of r", [sectionId]); if (!next) break;
      const ev = await evaluate(tx, next.student_id, sectionId); const blocks = ev.blocking.filter((b) => !/Already registered/.test(b) && (!next.override_reason || NEVER.test(b)));
      if (blocks.length) { await tx.exec("update registrations set status='rejected', reason=$2, waitlist_position=null where id=$1", [next.id, "Removed from waitlist: " + blocks.join(" ")]); await notifyStudent(tx, tenantId, next.student_id, `Removed from the waitlist for ${ev.courseCode}`, blocks.join(" "), "/app/portal/register"); continue; }
      const needsAdviser = !!next.adviser && !next.approved_by;
      await tx.exec("update registrations set status=$2, waitlist_position=null where id=$1", [next.id, needsAdviser ? "pending_approval" : "enrolled"]); await tx.exec("update sections set enrolled=enrolled+1 where id=$1", [sectionId]);
      await notifyStudent(tx, tenantId, next.student_id, "You have a seat", needsAdviser ? `A seat opened up in ${ev.courseCode}. It is held for you until your adviser approves.` : `A seat opened up in ${ev.courseCode} and you were moved off the waitlist.`, "/app/portal/register"); if (needsAdviser) await askAdviser(tx, tenantId, next.adviser!, ev.courseCode);
    }
    await tx.exec(`with ranked as (select id, row_number() over (order by waitlist_position) rn from registrations where section_id=$1 and status='waitlisted') update registrations r set waitlist_position=ranked.rn from ranked where r.id=ranked.id`, [sectionId]);
  });
}
/** End a live registration, free its seat and offer the seat to the waitlist. */
export async function release(tx: Tx, tenantId: string, registrationId: string, newStatus: "dropped" | "withdrawn" | "rejected", reason?: string) {
  const at = await tx.maybe<{ section_id: string }>("select section_id from registrations where id=$1", [registrationId]); if (!at) throw new UserError("This registration is not active.");
  await tx.exec("select 1 from sections where id=$1 for update", [at.section_id]); // always section first, then registration: the same order as registering, so the two never deadlock
  const r = await tx.one<{ status: string }>("select status from registrations where id=$1 for update", [registrationId]); if (!["enrolled", "pending_approval", "waitlisted"].includes(r.status)) throw new UserError("This registration is not active.");
  await tx.exec("update registrations set status=$2, dropped_on=current_date, reason=$3, waitlist_position=null where id=$1", [registrationId, newStatus, reason ?? null]);
  if (r.status !== "waitlisted") await tx.exec("update sections set enrolled=greatest(0, enrolled-1) where id=$1", [at.section_id]);
  await fillSeats(tx, tenantId, at.section_id);
}
/** Drop every live registration of a student who is leaving or changing programme. */
/** Ends what is still running. Courses already finished (term over, or result published) stay in the student's history as they were. */
export async function releaseAll(tx: Tx, tenantId: string, studentId: string, reason: string) {
  const live = await tx.q<{ id: string }>("select r.id from registrations r join terms t on t.id=r.term_id where r.student_id=$1 and r.status in ('enrolled','pending_approval','waitlisted') and t.status<>'closed' and t.ends_on >= current_date and not exists (select 1 from results x where x.registration_id=r.id and x.state='published') order by r.section_id", [studentId]); for (const r of live) await release(tx, tenantId, r.id, "withdrawn", reason); return live.length;
}
