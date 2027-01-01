/** Rules added or corrected by the second review against the scope document. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { addComponent, approveResults, decideRevaluation, moderateMarks, publishResults, removeComponent, requestRevaluation, returnMarks, saveMarks, submitMarks } from "@/lib/assessment-actions";
import { marksRevision } from "@/lib/assessment";
import { commitImport, previewImport } from "@/lib/data-actions";
import { decideRefund, postAdjustment, recordReceipt, requestRefund } from "@/lib/fees-actions";
import { applyForExams, createExam, decideExamApplication, issueHallTicket, markExamAttendance, assignInvigilator } from "@/lib/exams-actions";
import { addCalendarEvent, addPlanItem, markPlanItem, postNotice, removeNotice } from "@/lib/notice-actions";
import { calendar, studentNotices, staffNotices } from "@/lib/notices";
import { changeMemberAccess, inviteUser, setMemberStatus } from "@/lib/people-actions";
import { decideProgression, markAlumni } from "@/lib/progression-actions";
import { dropRegistration, updateSection } from "@/lib/teaching-actions";
import { changeStudentStatus, decideRequest, inviteGuardian, transferProgramme } from "@/lib/students-actions";
import { duesFor } from "@/lib/fees";
import { REPORTS, reportsFor, runReport } from "@/lib/reports";
import { canSeeStudent } from "@/lib/scope";
import { sectionRole } from "@/lib/section-scope";
import { run, type Tx } from "@/lib/db";
import type { TenantAuth } from "@/lib/auth/session";
import { submit } from "./helpers/session";
import { closeWorlds, day, makeUser, makeWorld, type World } from "./helpers/world";

let w: World, registrar: TenantAuth, ctrl: TenantAuth;
beforeAll(async () => { w = await makeWorld({ attendanceMin: 0 }); registrar = await w.staff("registrar"); ctrl = await w.staff("exam_controller"); });
afterAll(async () => { await closeWorlds(); });
const as = <T>(a: TenantAuth, fn: (tx: Tx) => Promise<T>) => run({ userId: a.user.id, tenantId: a.workspace.id, campusIds: a.membership.campusIds }, fn);
const limited = (a: TenantAuth, campusIds: string[], departmentId: string | null = null): TenantAuth => ({ ...a, membership: { ...a.membership, campusIds, departmentId } });
const regStatus = async (id: string) => (await w.one<{ status: string }>("select status from registrations where id=$1", [id])).status;

describe("progression", () => {
  const decide = (student_id: string, decision: string, reason = "Decided by the board") => submit(registrar, decideProgression, { student_id, term_id: w.term, decision, reason });
  const termNo = async (s: { enrolment: string }) => (await w.one<{ n: number }>("select current_term_no n from enrolments where id=$1", [s.enrolment])).n;
  it("promotion moves the student up one semester, once, and changing it back moves them down", async () => {
    const s = await w.student(); await w.register(s, await w.section());
    await decide(s.id, "promote"); expect(await termNo(s)).toBe(2); await decide(s.id, "promote"); expect(await termNo(s)).toBe(2);
    await decide(s.id, "hold"); expect(await termNo(s)).toBe(1); await decide(s.id, "promote"); expect(await termNo(s)).toBe(2);
  });
  it("two promotions at the same moment still count once", async () => {
    for (let i = 0; i < 6; i++) { const s = await w.student(); await w.register(s, await w.section()); await Promise.all([decide(s.id, "promote"), decide(s.id, "promote")]); expect(await termNo(s)).toBe(2); }
  });
  it("does not go past the last semester, and needs a registration in the term", async () => {
    const s = await w.student(); expect((await decide(s.id, "promote")).error).toMatch(/not registered in that term/);
    await w.register(s, await w.section()); await w.exec("update enrolments set current_term_no=8 where id=$1", [s.enrolment]); expect((await decide(s.id, "promote")).message).toMatch(/graduation review/); expect(await termNo(s)).toBe(8);
  });
  it("only a graduate becomes an alumnus", async () => {
    const s = await w.student(), g = await w.student("graduated"); expect((await submit(registrar, markAlumni, { student_id: s.id })).error).toMatch(/graduated/); expect((await submit(registrar, markAlumni, { student_id: g.id })).ok).toBe(true);
    expect(await w.one("select status from students where id=$1", [g.id])).toEqual({ status: "alumni" });
  });
});

describe("leaving, returning and moving", () => {
  const change = (id: string, status: string) => submit(registrar, changeStudentStatus, { id, status, reason: "Asked by the family" });
  it("nobody can be made a graduate from the status form, and graduates cannot be changed there", async () => {
    const s = await w.student(), g = await w.student("graduated"); expect((await change(s.id, "graduated")).ok).toBe(false); expect((await change(g.id, "active")).error).toMatch(/graduate/);
  });
  it("withdrawal ends running courses only; a finished course stays in the history", async () => {
    const s = await w.student(); const live = await w.register(s, await w.section()); await w.result(s); await change(s.id, "withdrawn");
    expect(await regStatus(live)).toBe("withdrawn"); expect(await w.one("select count(*)::int n from registrations where student_id=$1 and status='enrolled'", [s.id])).toEqual({ n: 1 });
  });
  it("coming back reopens the earlier enrolment with its semester", async () => {
    const s = await w.student(); await w.exec("update enrolments set current_term_no=3 where id=$1", [s.enrolment]); await change(s.id, "withdrawn"); expect((await change(s.id, "active")).ok).toBe(true);
    expect(await w.one("select status, current_term_no, ends_on from enrolments where id=$1", [s.enrolment])).toEqual({ status: "active", current_term_no: 3, ends_on: null });
  });
  it("a programme move keeps the identity, results and money, closes the old enrolment and asks finance", async () => {
    const s = await w.student(); const live = await w.register(s, await w.section()); await w.owes(s, 50000); const fin = await w.staff("finance");
    const prog = await w.insert("programmes", { department_id: w.dept, campus_id: w.campus, code: `BSC${s.no}`, name: "B.Sc", duration_terms: 6, credits_required: 4 }); const batch = await w.insert("batches", { programme_id: prog, regulation_id: w.reg, name: "B2026", intake_year: 2026 });
    const go = (x = {}) => submit(registrar, transferProgramme, { student_id: s.id, batch_id: batch, term_no: 2, reason: "Changed course of study", ...x });
    expect((await go({ term_no: 7 })).error).toMatch(/6 semesters/); expect((await go()).message).toMatch(/1 registration/); expect(await regStatus(live)).toBe("withdrawn");
    expect(await w.db((tx) => tx.q("select programme_id, status, current_term_no from enrolments where student_id=$1 order by status", [s.id]))).toEqual([{ programme_id: prog, status: "active", current_term_no: 2 }, { programme_id: w.programme, status: "transferred_out", current_term_no: 1 }]);
    expect(await w.one("select student_no, status from students where id=$1", [s.id])).toEqual({ student_no: s.no, status: "active" }); expect(await w.one("select sum(amount_minor)::int n from fee_ledger where student_id=$1", [s.id])).toEqual({ n: 50000 });
    expect(await w.one("select count(*)::int n from notifications where user_id=$1 and title like 'Programme transfer%'", [fin.user.id])).toEqual({ n: 1 }); expect((await go()).error).toMatch(/already in that batch/);
  });
  it("service requests follow their steps", async () => {
    const s = await w.student(); const id = await w.insert("service_requests", { student_id: s.id, kind: "bonafide", details: "For a bank" }); const to = (decision: string) => submit(registrar, decideRequest, { id, decision, reason: "Checked the record" });
    expect((await to("completed")).ok).toBe(false); expect((await to("approved")).ok).toBe(true); expect((await to("rejected")).error).toMatch(/approved cannot be marked rejected/); expect((await to("completed")).ok).toBe(true); expect((await to("approved")).ok).toBe(false);
  });
  it("a guardian login cannot be given to someone who already has access", async () => { const s = await w.student(); expect((await submit(registrar, inviteGuardian, { student_id: s.id, email: ctrl.user.email })).error).toMatch(/already has access/); });
});

describe("waitlist and sections", () => {
  it("a free seat goes to the first person who still qualifies", async () => {
    const t = await w.section(); await w.exec("update sections set capacity=1 where id=$1", [t.id]); const [a, b, c] = [await w.student(), await w.student("withdrawn"), await w.student()];
    const ra = await w.register(a, t); const wait = async (s: { id: string }, pos: number) => { const id = await w.register(s, t, "waitlisted"); await w.exec("update registrations set waitlist_position=$2 where id=$1", [id, pos]); return id; }; const rb = await wait(b, 1), rc = await wait(c, 2);
    expect((await submit(registrar, dropRegistration, { id: ra, reason: "Changed plans" })).ok).toBe(true); expect(await regStatus(rb)).not.toBe("enrolled"); expect(["enrolled", "pending_approval"]).toContain(await regStatus(rc));
    expect(await w.one("select enrolled from sections where id=$1", [t.id])).toEqual({ enrolled: 1 });
  });
  it("cancelling a section ends its registrations and tells the students", async () => {
    const t = await w.section(); const s = await w.student(); const me = await w.login(s); const r = await w.register(s, t); const v = (await w.one<{ version: number }>("select version from sections where id=$1", [t.id])).version;
    expect((await submit(registrar, updateSection, { id: t.id, version: v, capacity: 60, status: "cancelled" })).ok).toBe(true); expect(await regStatus(r)).not.toBe("enrolled"); expect((await w.one<{ n: number }>("select count(*)::int n from notifications where user_id=$1", [me.user.id])).n).toBeGreaterThan(0);
  });
});

describe("marks", () => {
  async function graded() {
    const t = await w.staff("faculty"); const sec = await w.section(t); const s = await w.student(); await w.register(s, sec);
    await submit(t, addComponent, { section_id: sec.id, name: "Internal", kind: "internal", weight_pct: 50, max_marks: 50 }); await submit(t, addComponent, { section_id: sec.id, name: "Final", kind: "external", weight_pct: 50, max_marks: 100 });
    const c = await w.db((tx) => tx.q<{ id: string; kind: string }>("select id, kind from assessment_components where section_id=$1", [sec.id])); const id = (k: string) => c.find((x) => x.kind === k)!.id;
    return { t, sec, s, int: id("internal"), ext: id("external"), save: (i: string, e: string, extra = {}) => submit(t, saveMarks, { section_id: sec.id, [`m_${s.id}_${id("internal")}`]: i, [`m_${s.id}_${id("external")}`]: e, ...extra }) };
  }
  it("a component can only be removed through its own section", async () => {
    const x = await graded(), y = await graded(); await y.save("40", "60"); expect((await submit(x.t, removeComponent, { id: y.ext, section_id: x.sec.id })).error).toMatch(/not part of this section/); expect(await w.one("select count(*)::int n from marks where component_id=$1", [y.ext])).toEqual({ n: 1 });
  });
  it("two people with the same grid open cannot overwrite each other", async () => {
    const x = await graded(); const rev = await as(x.t, (tx) => marksRevision(tx, x.sec.id)); expect((await x.save("40", "60", { revision: rev })).ok).toBe(true); expect((await x.save("10", "10", { revision: rev })).ok).toBe(false);
    expect(await w.one("select marks::float m from marks where component_id=$1", [x.ext])).toEqual({ m: 60 });
  });
  it("returning marks drops the moderated figure, so the teacher's correction counts", async () => {
    const x = await graded(); await x.save("40", "60"); await submit(x.t, submitMarks, { section_id: x.sec.id }); await submit(ctrl, moderateMarks, { section_id: x.sec.id, note: "Scaled up by five", [`mod_${x.s.id}_${x.ext}`]: "65" });
    expect(await w.one("select moderated_marks::float m from marks where component_id=$1", [x.ext])).toEqual({ m: 65 }); await submit(ctrl, returnMarks, { section_id: x.sec.id, reason: "Wrong sheet used" }); expect(await w.one("select moderated_marks m from marks where component_id=$1", [x.ext])).toEqual({ m: null });
  });
  it("a revaluation cannot pass a student whose external paper is still below its minimum", async () => {
    const x = await graded(); await x.save("50", "10"); await submit(x.t, submitMarks, { section_id: x.sec.id }); await submit(ctrl, moderateMarks, { section_id: x.sec.id, note: "No change needed" }); await submit(w.owner, approveResults, { section_id: x.sec.id }); await submit(ctrl, publishResults, { section_id: x.sec.id });
    const r = await w.one<{ id: string; outcome: string; pct: number }>("select id, outcome, total_pct::float pct from results where section_id=$1", [x.sec.id]); expect(r).toMatchObject({ outcome: "fail", pct: 55 }); const me = await w.login(x.s);
    const ask = async (pct: number) => { expect((await submit(me, requestRevaluation, { result_id: r.id, reason: "Question four was missed" })).ok).toBe(true); expect((await submit(me, requestRevaluation, { result_id: r.id, reason: "Again, please look" })).ok).toBe(false); const rv = await w.one<{ id: string }>("select id from revaluations where result_id=$1 and status='requested'", [r.id]); return submit(ctrl, decideRevaluation, { id: rv.id, decision: "accepted", reason: "Re-marked by a second examiner", new_total_pct: pct }); };
    expect((await ask(62)).message).toMatch(/below the 35% minimum/); expect(await w.one("select outcome from results where id=$1", [r.id])).toEqual({ outcome: "fail" }); // external 10% + 7/50 = 24%
    await ask(70); expect(await w.one("select outcome from results where id=$1", [r.id])).toEqual({ outcome: "pass" }); // external 40%
  });
});

describe("exams", () => {
  const sched = async (sec: { id: string }, room: string, date: string) => { const r = await submit(ctrl, createExam, { section_id: sec.id, room_id: room, exam_date: date, starts: "09:00", ends: "11:00" }); if (!r.ok) throw new Error(r.error); return (await w.one<{ id: string }>("select id from exams where section_id=$1", [sec.id])).id; };
  const issue = (s: { id: string }) => submit(ctrl, issueHallTicket, { student_id: s.id, term_id: w.term }); const ticket = (s: { id: string }) => w.one<{ status: string; reasons: string[] }>("select status, reasons from hall_tickets where student_id=$1 order by version desc limit 1", [s.id]);
  it("someone who joins after scheduling gets the next seat with the ticket, until the hall is full", async () => {
    const sec = await w.section(); const [a, b, c] = [await w.student(), await w.student(), await w.student()]; await w.register(a, sec); const id = await sched(sec, await w.room(2), day(60)); await w.register(b, sec); await w.register(c, sec);
    await issue(b); expect(await w.one("select seat_no from exam_seats where exam_id=$1 and student_id=$2", [id, b.id])).toEqual({ seat_no: 2 }); expect((await ticket(b)).status).toBe("active"); await issue(c); expect(await ticket(c)).toMatchObject({ status: "withheld", reasons: [expect.stringMatching(/is full/)] });
  });
  it("a new exam withdraws tickets that do not show it", async () => {
    const s = await w.student(), x = await w.section(), y = await w.section(); await w.register(s, x); await w.register(s, y); await sched(x, await w.room(), day(61)); await issue(s); expect((await ticket(s)).status).toBe("active"); await sched(y, await w.room(), day(62)); expect((await ticket(s)).status).toBe("superseded");
  });
  it("when the term asks for an application, there is no ticket without an approved one", async () => {
    const v = await makeWorld({ attendanceMin: 0 }); const office = await v.staff("exam_controller"); await v.exec("update terms set exam_application_required=true where id=$1", [v.term]); const s = await v.student(), sec = await v.section(); await v.register(s, sec); const me = await v.login(s);
    const give = () => submit(office, issueHallTicket, { student_id: s.id, term_id: v.term }); const last = () => v.one<{ status: string }>("select status from hall_tickets where student_id=$1 order by version desc limit 1", [s.id]); await give(); expect((await last()).status).toBe("withheld");
    const apply = () => submit(me, applyForExams, { term_id: v.term, fee_reference: "RCPT-1", confirm: "on" }); expect((await apply()).ok).toBe(true); expect((await apply()).error).toMatch(/already waiting/); const id = (await v.one<{ id: string }>("select id from exam_applications where student_id=$1", [s.id])).id;
    expect((await submit(office, decideExamApplication, { id, decision: "rejected" })).ok).toBe(false); expect((await submit(office, decideExamApplication, { id, decision: "rejected", reason: "Fee receipt not found" })).ok).toBe(true); expect((await apply()).ok).toBe(true); expect((await submit(office, decideExamApplication, { id, decision: "approved" })).ok).toBe(true);
    await give(); expect((await last()).status).toBe("active");
  });
  it("only an invigilator of the exam or the exam office takes attendance, and not before the day", async () => {
    const sec = await w.section(); const s = await w.student(); await w.register(s, sec); const id = await sched(sec, await w.room(), day(0)); const inv = await w.staff("faculty"), other = await w.staff("faculty"); await submit(ctrl, assignInvigilator, { exam_id: id, membership_id: inv.membership.id });
    const mark = (who: TenantAuth, exam = id) => submit(who, markExamAttendance, { exam_id: exam, [`s_${s.id}`]: "absent" }); expect((await mark(other)).error).toMatch(/invigilator/); expect((await mark(inv)).message).toMatch(/1 absent/); await w.exec("update exams set exam_date=$2 where id=$1", [id, day(1)]); expect((await mark(ctrl)).error).toMatch(/on the day/);
  });
});

describe("money on one student changed by two people at once", () => {
  const balance = (id: string) => w.db((tx) => duesFor(tx, id));
  it("two receipts, or a receipt and a concession, cannot take the account below zero", async () => {
    const f1 = await w.staff("finance"), f2 = w.owner; const pay = (who: TenantAuth, id: string) => submit(who, recordReceipt, { student_id: id, amount: "1000", method: "cash" });
    for (let i = 0; i < 8; i++) {
      const s = await w.student(); await w.owes(s, 100000); const r = await Promise.all([pay(f1, s.id), pay(f2, s.id)]); expect(r.filter((x) => x.ok)).toHaveLength(1); expect(await balance(s.id)).toBe(0);
      const t = await w.student(); await w.owes(t, 100000); const q = await Promise.all([pay(f1, t.id), submit(f2, postAdjustment, { student_id: t.id, kind: "concession", amount: "1000", reason: "Approved by the board" })]); expect(q.filter((x) => x.ok)).toHaveLength(1); expect(await balance(t.id)).toBe(0);
    }
  });
  it("one refund approved twice at the same moment is paid once", async () => {
    const f = await w.staff("finance");
    for (let i = 0; i < 8; i++) {
      const s = await w.student(); await w.owes(s, 100000); await submit(f, recordReceipt, { student_id: s.id, amount: "1000", method: "cash" }); const p = await w.one<{ id: string }>("select id from fee_payments where student_id=$1", [s.id]); expect((await submit(f, requestRefund, { payment_id: p.id, amount: "1000", reason: "Paid by mistake" })).ok).toBe(true);
      const id = (await w.one<{ id: string }>("select r.id from refunds r where r.payment_id=$1", [p.id])).id; const ok = () => submit(w.owner, decideRefund, { id, decision: "approved", reason: "Checked the receipt" }); const r = await Promise.all([ok(), ok()]); expect(r.filter((x) => x.ok)).toHaveLength(1); expect(await balance(s.id)).toBe(100000);
    }
  });
});

describe("who can see and do what", () => {
  it("a campus limit hides the other campuses' students and everything recorded about them", async () => {
    const north = await w.insert("campuses", { code: "NORTH", name: "North" }); const prog = await w.insert("programmes", { department_id: w.dept, campus_id: north, code: "NBSC", name: "North B.Sc", duration_terms: 6, credits_required: 4 }); const batch = await w.insert("batches", { programme_id: prog, regulation_id: w.reg, name: "N2026", intake_year: 2026 });
    const here = await w.student(), there = await w.student(); await w.exec("delete from enrolments where id=$1", [there.enrolment]); await w.insert("enrolments", { student_id: there.id, programme_id: prog, batch_id: batch, starts_on: day(-30) }); await w.owes(there, 100); await w.owes(here, 100); const who = limited(registrar, [w.campus]);
    expect(await as(who, (tx) => canSeeStudent(who, tx, here.id))).toBe(true); expect(await as(who, (tx) => canSeeStudent(who, tx, there.id))).toBe(false); expect(await as(who, (tx) => tx.q("select 1 from fee_ledger where student_id=$1", [there.id]))).toEqual([]);
    expect((await submit(who, changeStudentStatus, { id: there.id, status: "deferred", reason: "Trying to reach across" })).error).toMatch(/not found/); expect(await as(registrar, (tx) => canSeeStudent(registrar, tx, there.id))).toBe(true);
    await submit(registrar, transferProgramme, { student_id: there.id, batch_id: w.batch, term_no: 1, reason: "Moved to the main campus" }); expect(await as(who, (tx) => canSeeStudent(who, tx, there.id))).toBe(true); // visibility follows the student
  });
  it("a user manager without role rights cannot hand out or touch sensitive roles", async () => {
    const role = async (key: string) => (await w.one<{ id: string }>("select id from roles where key=$1", [key])).id; await w.insert("roles", { key: "hr", name: "HR", permissions: ["users.manage", "academics.read"] }); const hr = await w.signedIn(await makeUser("HR"), "hr"); const target = await w.staff("faculty");
    const give = async (key: string) => submit(hr, changeMemberAccess, { id: target.membership.id, version: (await w.one<{ v: number }>("select version v from memberships where id=$1", [target.membership.id])).v, role_id: await role(key), reason: "New responsibilities" });
    expect((await give("owner")).ok).toBe(false); expect((await give("finance")).ok).toBe(false); expect((await submit(hr, inviteUser, { email: "x@rules.test", role_id: await role("owner") })).ok).toBe(false); expect((await submit(hr, setMemberStatus, { id: w.owner.membership.id, to: "suspended", reason: "Should not work" })).ok).toBe(false); expect((await give("dept_head")).ok).toBe(true);
  });
  it("a section belongs to its teacher, its department head and the registrar", async () => {
    const t = await w.staff("faculty"), other = await w.staff("faculty"); const sec = await w.section(t); const head = limited(await w.staff("dept_head"), [], w.dept), stranger = await w.staff("dept_head"); const role = (a: TenantAuth) => as(a, (tx) => sectionRole(a, tx, sec.id));
    expect([await role(t), await role(other), await role(head), await role(stranger), await role(registrar)]).toEqual(["teach", null, "oversee", null, "manage"]);
  });
  it("reports: money and admissions need their own permission, and a head sees one department", async () => {
    const head = limited(await w.staff("dept_head"), [], w.dept), lost = await w.staff("dept_head"); const keys = (a: TenantAuth) => reportsFor(a).map((r) => r.key); expect(keys(head)).not.toContain("fee-collection"); expect(reportsFor(head).every((r) => r.deptScoped)).toBe(true); expect(keys(lost)).toEqual([]);
    expect(keys(ctrl)).not.toContain("fee-collection"); expect(keys(w.owner)).toHaveLength(REPORTS.length); await expect(as(head, (tx) => runReport(tx, head, REPORTS.find((r) => r.key === "fee-collection")!))).rejects.toThrow(/access/); for (const r of REPORTS) await as(w.owner, (tx) => runReport(tx, w.owner, r));
  });
});

describe("notices, calendar and teaching plan", () => {
  it("a section notice reaches that section only, and only its teacher can post it", async () => {
    const t = await w.staff("faculty"), other = await w.staff("faculty"); const sec = await w.section(t); const a = await w.student(), b = await w.student(); await w.register(a, sec); const la = await w.login(a), lb = await w.login(b);
    const post = (who: TenantAuth, x = {}) => submit(who, postNotice, { title: `Lab moved ${sec.code}`, body: "Room 4 today", audience: "section", section_id: sec.id, ...x }); expect((await post(other)).ok).toBe(false); expect((await post(t, { audience: "all" })).ok).toBe(false); expect((await post(t)).message).toMatch(/1 person notified/);
    const sees = async (l: TenantAuth, s: string) => (await as(l, (tx) => studentNotices(tx, l.user.id, s))).some((n) => n.title.endsWith(sec.code)); expect(await sees(la, a.id)).toBe(true); expect(await sees(lb, b.id)).toBe(false); expect((await as(other, (tx) => staffNotices(tx, other))).some((n) => n.title.endsWith(sec.code))).toBe(false);
  });
  it("staff notices stay with staff, expired ones disappear, and only the author or an office removes one", async () => {
    const s = await w.student(), l = await w.login(s), f = await w.staff("faculty"); await submit(registrar, postNotice, { title: "Staff meeting", body: "At four", audience: "staff" }); await submit(registrar, postNotice, { title: "Old news", body: "Gone", audience: "all", expires_on: day(0) }); await w.exec("update notices set expires_on=$1 where title='Old news'", [day(-1)]);
    expect(await as(l, (tx) => studentNotices(tx, l.user.id, s.id))).toEqual([]); const seen = await as(f, (tx) => staffNotices(tx, f)); expect(seen.map((n) => n.title)).toEqual(["Staff meeting"]); expect((await submit(f, removeNotice, { id: seen[0]!.id })).ok).toBe(false); expect((await submit(ctrl, removeNotice, { id: seen[0]!.id })).ok).toBe(true);
  });
  it("the calendar shows each audience its own entries plus term dates", async () => {
    expect((await submit(registrar, addCalendarEvent, { title: "Backwards", kind: "event", starts_on: day(5), ends_on: day(4), audience: "all" })).ok).toBe(false); await submit(registrar, addCalendarEvent, { title: "Audit", kind: "event", starts_on: day(5), audience: "staff" }); await submit(registrar, addCalendarEvent, { title: "Sports day", kind: "event", starts_on: day(6), audience: "all" });
    const t = (await as(registrar, (tx) => calendar(tx, "students"))).map((e) => e.title); expect(t).toContain("Sports day"); expect(t).not.toContain("Audit"); expect(t).toContain("Autumn: term dates"); expect((await submit(await w.staff("faculty"), addCalendarEvent, { title: "No", kind: "event", starts_on: day(5), audience: "all" })).ok).toBe(false);
  });
  it("only the people responsible for a section plan it", async () => {
    const t = await w.staff("faculty"), sec = await w.section(t); const add = (who: TenantAuth) => submit(who, addPlanItem, { section_id: sec.id, week_no: 1, topic: "Trees" }); expect((await add(await w.staff("faculty"))).ok).toBe(false); expect((await add(t)).ok).toBe(true);
    const id = (await w.one<{ id: string }>("select id from teaching_plan_items where section_id=$1", [sec.id])).id; await submit(t, markPlanItem, { id, covered: "yes" }); expect(await w.one("select covered_on from teaching_plan_items where id=$1", [id])).toEqual({ covered_on: day(0) });
  });
});

describe("importing past results", () => {
  const H = "student_no,course_code,term_name,grade,total_pct,outcome\n"; const file = (t: string) => new File([t], "marks.csv", { type: "text/csv" }); const up = (t: string, kind = "historical_marks") => submit(registrar, previewImport, { kind, file: file(t) });
  const jobId = (r: { redirect: string | null; error: string }) => { const m = /job=([0-9a-f-]+)/.exec(r.redirect ?? ""); if (!m) throw new Error(r.error); return m[1]!; };
  let past: string; beforeAll(async () => { past = await w.insert("terms", { name: "Spring 2024", starts_on: "2024-01-05", ends_on: "2024-06-01", status: "closed" }); });
  it("checks each row against the student's own regulation", async () => {
    const s = await w.student(), [c, d, e, o, f] = [await w.section(), await w.section(), await w.section(), await w.section(), await w.section()]; const row = (...x: string[]) => x.join(",") + "\n";
    const id = jobId(await up(H + row(s.no, c.code, "Spring 2024", "B", "65", "") + row(s.no, c.code, "Spring 2024", "B", "65", "") + row(s.no, d.code, "Spring 2024", "Z", "", "") + row(s.no, o.code, "Spring 2024", "O", "65", "") + row(s.no, f.code, "Spring 2024", "F", "", "pass") + row(s.no, d.code, "Autumn", "B", "", "") + row("NOPE", d.code, "Spring 2024", "B", "", "") + row(s.no, e.code, "Spring 2024", "", "", "absent")));
    const rows = (await w.one<{ rows: Array<{ error: string | null }> }>("select rows from import_jobs where id=$1", [id])).rows.map((r) => r.error); expect(rows[0]).toBeNull(); expect(rows[1]).toMatch(/twice/); expect(rows[3]).toMatch(/is grade B/); expect(rows[5]).toMatch(/not over/); expect(rows[6]).toMatch(/Unknown student/); expect(rows[7]).toBeNull();
    expect(rows[2]).toMatch(/Grade Z is not in regulation/); expect(rows[4]).toMatch(/is a fail/);
  });
  it("needs a second person and a sign-off, then counts towards credits and prerequisites; the same file is refused afterwards", async () => {
    const s = await w.student(), c = await w.section(); const text = H + `${s.no},${c.code},Spring 2024,B,65,\n`; const id = jobId(await up(text)); const go = (who: TenantAuth, x: Record<string, string> = { signed_off: "on" }) => submit(who, commitImport, { id, ...x });
    expect((await go(registrar)).ok).toBe(false); expect((await go(ctrl, {})).fields.signed_off).toBeTruthy(); expect((await go(ctrl)).ok).toBe(true); expect((await go(ctrl)).ok).toBe(false);
    expect(await w.one("select grade, grade_points::float p, outcome, state, source, credits, term_id from results where student_id=$1", [s.id])).toEqual({ grade: "B", p: 7, outcome: "pass", state: "published", source: "imported", credits: 4, term_id: past }); expect((await up(text)).error).toMatch(/already imported/);
  });
  it("the uploader cannot sign off their own file even with every permission", async () => { const s = await w.student(), c = await w.section(); const r = await submit(w.owner, previewImport, { kind: "historical_marks", file: file(H + `${s.no},${c.code},Spring 2024,C,,\n`) }); expect((await submit(w.owner, commitImport, { id: jobId(r), signed_off: "on" })).error).toMatch(/Someone other/); });
  it("a second opening balance for the same student is refused, whatever the file", async () => {
    const s = await w.student(); const HB = "student_no,amount_rupees,note\n"; await submit(registrar, commitImport, { id: jobId(await up(HB + `${s.no},100,\n`, "opening_balances")), signed_off: "on" }); const id = jobId(await up(HB + `${s.no},200,\n`, "opening_balances")); expect((await w.one<{ rows: Array<{ error: string }> }>("select rows from import_jobs where id=$1", [id])).rows[0]!.error).toMatch(/already has an opening balance/);
  });
});
