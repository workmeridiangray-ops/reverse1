import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { assignInvigilator, createExam, deleteExam, grantException, issueHallTicket, logIncident } from "@/lib/exams-actions";
import type { TenantAuth } from "@/lib/auth/session";
import { submit } from "./helpers/session";
import { closeWorlds, day, makeWorld, type World } from "./helpers/world";

let w: World, ctrl: TenantAuth;
beforeAll(async () => { w = await makeWorld({ attendanceMin: 75 }); ctrl = await w.staff("exam_controller"); });
afterAll(async () => { await closeWorlds(); });
const exam = (section: string, room: string, date: string, starts: string, ends: string, who = ctrl) => submit(who, createExam, { section_id: section, room_id: room, exam_date: date, starts, ends });
const examOf = (section: string) => w.one<{ id: string }>("select id from exams where section_id=$1", [section]);

describe("scheduling an exam", () => {
  it("allocates one seat per enrolled student in student-number order, and none to waitlisted students", async () => {
    const s = await w.section(); const a = await w.student(), b = await w.student(), waiting = await w.student();
    await w.register(b, s); await w.register(a, s); await w.register(waiting, s, "waitlisted");
    expect((await exam(s.id, await w.room(), day(40), "09:00", "12:00")).message).toContain("2 seat(s)");
    const seats = await w.db((tx) => tx.q<{ student_id: string; seat_no: number }>("select student_id, seat_no from exam_seats where exam_id=(select id from exams where section_id=$1) order by seat_no", [s.id]));
    expect(seats).toEqual([{ student_id: a.id, seat_no: 1 }, { student_id: b.id, seat_no: 2 }]);
  });
  it("refuses a hall smaller than the class", async () => {
    const s = await w.section(); await w.register(await w.student(), s); await w.register(await w.student(), s);
    const r = await exam(s.id, await w.room(1), day(41), "09:00", "12:00");
    expect(r.error).toMatch(/seats 1 but 2 students/); expect(r.fields.room_id).toBeTruthy();
  });
  it("refuses an end time that is not after the start", async () => {
    expect((await exam((await w.section()).id, await w.room(), day(41), "12:00", "12:00")).fields.ends).toBeTruthy();
  });
  it("refuses an overlapping exam in the same hall but allows back-to-back ones", async () => {
    const room = await w.room(); expect((await exam((await w.section()).id, room, day(42), "09:00", "11:00")).ok).toBe(true);
    expect((await exam((await w.section()).id, room, day(42), "10:30", "12:00")).error).toMatch(/already used for another exam/);
    expect((await exam((await w.section()).id, room, day(42), "11:00", "13:00")).ok).toBe(true);
  });
  it("two people booking the same hall at the same moment: exactly one succeeds", async () => {
    const room = await w.room(); const [s1, s2] = [await w.section(), await w.section()];
    const r = await Promise.all([exam(s1.id, room, day(43), "09:00", "11:00"), exam(s2.id, room, day(43), "09:00", "11:00")]);
    expect(r.filter((x) => x.ok)).toHaveLength(1); expect(r.find((x) => !x.ok)!.error).toMatch(/already used|clashes/);
  });
  it("refuses a hall that has a one-off room booking at that time", async () => {
    const room = await w.room(); await w.insert("room_bookings", { room_id: room, title: "Alumni meet", on_date: day(44), starts: "10:00", ends: "12:00", booked_by: ctrl.user.id });
    expect((await exam((await w.section()).id, room, day(44), "09:00", "11:00")).error).toMatch(/booked/i);
    await w.exec("update room_bookings set status='cancelled' where room_id=$1", [room]);
    expect((await exam((await w.section()).id, room, day(44), "09:00", "11:00")).ok).toBe(true);
  });
  it("refuses an exam that would put a student in two halls at once", async () => {
    const st = await w.student(); const [s1, s2] = [await w.section(), await w.section()]; await w.register(st, s1); await w.register(st, s2);
    expect((await exam(s1.id, await w.room(), day(45), "09:00", "11:00")).ok).toBe(true);
    const r = await exam(s2.id, await w.room(), day(45), "10:00", "12:00"); expect(r.error).toContain(st.no);
    expect((await exam(s2.id, await w.room(), day(45), "11:00", "13:00")).ok).toBe(true);
  });
  it("needs the exams permission", async () => {
    expect((await exam((await w.section()).id, await w.room(), day(46), "09:00", "11:00", await w.staff("faculty"))).error).toMatch(/permission/);
  });
  it("cannot touch another institution's section or hall", async () => {
    const other = await makeWorld(); const theirs = await other.section();
    expect((await exam(theirs.id, await w.room(), day(46), "09:00", "11:00")).error).toMatch(/could not be found/);
    expect((await exam((await w.section()).id, await other.room(), day(46), "09:00", "11:00")).error).toMatch(/could not be found/);
  });
});

describe("invigilation and incidents", () => {
  it("refuses an invigilator who already has an overlapping exam", async () => {
    const inv = await w.staff("faculty"); const [s1, s2, s3] = [await w.section(), await w.section(), await w.section()];
    await exam(s1.id, await w.room(), day(50), "09:00", "11:00"); await exam(s2.id, await w.room(), day(50), "10:00", "12:00"); await exam(s3.id, await w.room(), day(50), "14:00", "16:00");
    const assign = async (s: string) => submit(ctrl, assignInvigilator, { exam_id: (await examOf(s)).id, membership_id: inv.membership.id });
    expect((await assign(s1.id)).ok).toBe(true); expect((await assign(s2.id)).error).toMatch(/overlapping/); expect((await assign(s3.id)).ok).toBe(true);
  });
  it("cancelling an exam removes its seats and invigilators and withdraws the hall tickets that showed it", async () => {
    const s = await w.section(); const st = await w.student(); await w.register(st, s); await exam(s.id, await w.room(), day(51), "09:00", "11:00"); const { id } = await examOf(s.id);
    await submit(ctrl, assignInvigilator, { exam_id: id, membership_id: ctrl.membership.id }); await submit(ctrl, grantException, { student_id: st.id, term_id: w.term, reason: "Approved by the dean" }); await submit(ctrl, issueHallTicket, { student_id: st.id, term_id: w.term });
    expect((await submit(ctrl, deleteExam, { id })).message).toMatch(/1 hall ticket/);
    expect(await w.one("select (select count(*)::int from exams where id=$1) e, (select count(*)::int from exam_seats where exam_id=$1) s, (select count(*)::int from invigilation where exam_id=$1) i, (select count(*)::int from hall_tickets where student_id=$2 and status='active') t", [id, st.id])).toEqual({ e: 0, s: 0, i: 0, t: 0 });
    expect(await w.audited("exam.cancelled", id)).toBe(1);
  });
  it("keeps an exam that has an incident on record", async () => {
    const s = await w.section(); const st = await w.student(); await w.register(st, s); await exam(s.id, await w.room(), day(52), "09:00", "11:00"); const { id } = await examOf(s.id);
    expect((await submit(ctrl, logIncident, { exam_id: id, student_id: st.id, kind: "Late arrival", details: "Arrived 20 minutes late" })).ok).toBe(true);
    expect((await submit(ctrl, deleteExam, { id })).error).toMatch(/Incidents are recorded/); expect(await examOf(s.id)).toBeTruthy();
  });
});

describe("hall tickets", () => {
  const issue = (studentId: string) => submit(ctrl, issueHallTicket, { student_id: studentId, term_id: w.term });
  const tickets = (studentId: string) => w.db((tx) => tx.q<{ version: number; status: string; reasons: string[]; entries: Array<{ course: string; seat: number | null }> }>("select version, status, reasons, entries from hall_tickets where student_id=$1 order by version", [studentId]));
  it("is issued at exactly the minimum attendance, with the exam and seat on it", async () => {
    const st = await w.student(), s = await w.section(); await w.register(st, s); await w.attendance(st, s, 3, 4); await exam(s.id, await w.room(), day(60), "09:00", "11:00");
    expect((await issue(st.id)).message).toContain("v1 issued");
    expect(await tickets(st.id)).toMatchObject([{ version: 1, status: "active", entries: [{ course: s.code, seat: 1 }] }]);
  });
  it("is withheld for one short course even when the others are fine, and says which", async () => {
    const st = await w.student(), good = await w.section(), bad = await w.section(); await w.register(st, good); await w.register(st, bad); await w.attendance(st, good, 4, 4); await w.attendance(st, bad, 2, 4);
    const r = await issue(st.id); expect(r.message).toContain("withheld"); expect(r.message).toContain(`${bad.code}: Attendance 50.00%`); expect(r.message).not.toContain(good.code);
  });
  it("is withheld for unpaid dues, then issued as a new version once paid; the old one is superseded", async () => {
    const st = await w.student(), s = await w.section(); await w.register(st, s); await w.owes(st, 100);
    expect((await issue(st.id)).message).toContain("Outstanding dues"); await w.pays(st, 100); expect((await issue(st.id)).message).toContain("v2 issued");
    expect((await tickets(st.id)).map((t) => t.status)).toEqual(["superseded", "active"]);
  });
  it("an authorised exception allows it, needs a reason, and is printed on the ticket", async () => {
    const st = await w.student(), s = await w.section(); await w.register(st, s); await w.attendance(st, s, 1, 4); await issue(st.id);
    expect((await submit(ctrl, grantException, { student_id: st.id, term_id: w.term, reason: "ok" })).fields.reason).toBeTruthy();
    expect((await submit(ctrl, grantException, { student_id: st.id, term_id: w.term, reason: "Medical leave approved by the Dean" })).ok).toBe(true);
    expect((await issue(st.id)).message).toContain("issued"); expect((await tickets(st.id))[1]!.reasons.join()).toContain("authorised exception");
  });
  it("granting an exception needs its own permission", async () => {
    const st = await w.student(); const limited = { ...ctrl, membership: { ...ctrl.membership, permissions: ["exams.manage"] } };
    expect((await submit(limited, grantException, { student_id: st.id, term_id: w.term, reason: "Medical leave" })).error).toMatch(/permission/);
  });
  it("is refused when the student has no confirmed registration", async () => {
    const st = await w.student(); await w.register(st, await w.section(), "pending_approval"); expect((await issue(st.id)).error).toMatch(/no confirmed registrations/); expect(await tickets(st.id)).toEqual([]);
  });
});
