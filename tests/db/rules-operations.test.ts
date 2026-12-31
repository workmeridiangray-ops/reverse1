import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { enrolApplicant, offerNextWaitlisted } from "@/lib/admissions-actions";
import { bookRoom, setSubstitute } from "@/lib/campus-time-actions";
import { raiseDemands } from "@/lib/fees-actions";
import type { TenantAuth } from "@/lib/auth/session";
import { submit } from "./helpers/session";
import { closeWorlds, day, makeWorld, type World } from "./helpers/world";

let w: World, admissions: TenantAuth, registrar: TenantAuth, cycle = "", seq = 0;
beforeAll(async () => { w = await makeWorld(); admissions = await w.staff("admissions"); registrar = await w.staff("registrar"); cycle = await w.insert("admission_cycles", { name: "2026", intake_year: 2026, opens_on: day(-60), closes_on: day(60) }); });
afterAll(async () => { await closeWorlds(); });
const applicant = (category: string, status: string, rank: number | null = null) => w.insert("applications", { cycle_id: cycle, programme_id: w.programme, category, applicant_name: `Applicant ${++seq}`, applicant_email: `a${seq}@rules.test`, status, merit_rank: rank });
const statusOf = async (id: string) => (await w.one<{ status: string }>("select status from applications where id=$1", [id])).status;

describe("offering a freed seat to the waitlist", () => {
  const seats = (category: string, n: number, offered = 0) => w.insert("seat_matrix", { cycle_id: cycle, programme_id: w.programme, category, seats: n, offered });
  const offer = (id: string) => submit(admissions, offerNextWaitlisted, { seat_matrix_id: id, expires_on: day(7) });
  it("goes to the best-ranked person; unranked people come last", async () => { const m = await seats("General", 3); const unranked = await applicant("General", "waitlisted"), third = await applicant("General", "waitlisted", 3), first = await applicant("General", "waitlisted", 1); await offer(m); expect([await statusOf(first), await statusOf(third)]).toEqual(["offered", "waitlisted"]); await offer(m); expect(await statusOf(unranked)).toBe("waitlisted"); await offer(m); expect(await statusOf(unranked)).toBe("offered"); });
  it("is refused when no seat is free or nobody is waiting in that category", async () => { const full = await seats("OBC", 1, 1); await applicant("OBC", "waitlisted", 1); expect((await offer(full)).error).toMatch(/No seat is free/); expect((await offer(await seats("EWS", 1))).error).toMatch(/Nobody is on the waitlist/); });
  it("two officers clicking together never offer more seats than exist", async () => { const m = await seats("SC", 1); const a = await applicant("SC", "waitlisted", 1), b = await applicant("SC", "waitlisted", 2); const r = await Promise.all([offer(m), offer(m)]); expect(r.filter((x) => x.ok)).toHaveLength(1); expect((await Promise.all([a, b].map(statusOf))).sort()).toEqual(["offered", "waitlisted"]); });
});

describe("student numbers on enrolment", () => {
  const enrol = async () => submit(admissions, enrolApplicant, { id: await applicant("General", "accepted"), batch_id: w.batch });
  it("skip numbers that already exist, for example from an import", async () => {
    const taken = (await w.one<{ n: number }>("select count(*)::int n from students")).n + 2; await w.insert("students", { student_no: `2026${String(taken).padStart(5, "0")}`, full_name: "Imported" }); for (let i = 0; i < 3; i++) expect(await enrol()).toMatchObject({ error: "", ok: true });
    const nos = (await w.db((tx) => tx.q<{ student_no: string }>("select student_no from students where student_no ~ '^2026[0-9]{5}$'"))).map((x) => x.student_no); expect(new Set(nos).size).toBe(4);
  });
  it("two enrolments at the same moment both succeed", async () => { for (let i = 0; i < 4; i++) expect((await Promise.all([enrol(), enrol()])).map((x) => x.error)).toEqual(["", ""]); });
  it("the same applicant cannot be enrolled twice", async () => { const id = await applicant("General", "accepted"); const r = await Promise.all([1, 2].map(() => submit(admissions, enrolApplicant, { id, batch_id: w.batch }))); expect(r.filter((x) => x.ok)).toHaveLength(1); });
});

describe("raising fees in instalments", () => {
  it("parts add up exactly, step by the chosen gap, and are not raised twice", async () => {
    const fin = await w.staff("finance"); const st = await w.student(); const head = await w.insert("fee_heads", { code: "TUI", name: "Tuition", kind: "tuition" }); const plan = await w.insert("fee_plans", { programme_id: w.programme, term_no: 1, name: "S1" }); await w.exec("insert into fee_plan_items(tenant_id, plan_id, head_id, amount_minor) values ($1,$2,$3,1000001)", [w.tenantId, plan, head]);
    const raise = (instalments: number) => submit(fin, raiseDemands, { plan_id: plan, term_id: w.term, due_on: "2026-08-01", instalments, gap_days: 30 }); expect((await raise(7)).fields.instalments).toBeTruthy(); expect((await raise(3)).ok).toBe(true); expect((await raise(3)).message).toMatch(/^0 demand/);
    expect(await w.db((tx) => tx.q("select amount_minor, due_on from fee_ledger where student_id=$1 order by due_on", [st.id]))).toEqual([{ amount_minor: 333333, due_on: "2026-08-01" }, { amount_minor: 333333, due_on: "2026-08-31" }, { amount_minor: 333335, due_on: "2026-09-30" }]);
  });
});

describe("substitute teachers and rooms", () => {
  const date = day(7); const weekday = new Date(date).getUTCDay() || 7;
  async function lesson(teacher: TenantAuth, starts: string, ends: string, term = w.term) { const s = await w.section(teacher); const room = await w.room(); const slot = await w.insert("timetable_slots", { term_id: term, section_id: s.id, room_id: room, faculty_membership_id: teacher.membership.id, weekday, starts, ends }); return { room, session: await w.insert("class_sessions", { section_id: s.id, slot_id: slot, held_on: date }) }; }
  const cover = (session: string, who: TenantAuth) => submit(registrar, setSubstitute, { session_id: session, membership_id: who.membership.id });
  it("must be free: not teaching, and not already covering another class", async () => {
    const [absent1, absent2, sub] = [await w.staff("faculty"), await w.staff("faculty"), await w.staff("faculty")]; const l1 = await lesson(absent1, "09:00", "10:00"), l2 = await lesson(absent2, "09:30", "10:30"), later = await lesson(absent2, "11:00", "12:00"); expect((await cover(l1.session, absent2)).error).toMatch(/another class/);
    expect((await cover(l1.session, sub)).ok).toBe(true); expect((await cover(l2.session, sub)).error).toMatch(/covering/); expect((await cover(later.session, sub)).ok).toBe(true); expect((await w.one<{ n: number }>("select count(*)::int n from notifications where user_id=$1", [sub.user.id])).n).toBe(2);
  });
  it("a class from a term that is over does not make a teacher busy", async () => { const [absent, sub] = [await w.staff("faculty"), await w.staff("faculty")]; const old = await w.insert("terms", { name: "Old", starts_on: day(-300), ends_on: day(-200), status: "closed", add_drop_closes: day(-290) }); await lesson(sub, "14:00", "15:00", old); expect(await cover((await lesson(absent, "14:00", "15:00")).session, sub)).toMatchObject({ ok: true }); });
  it("a room cannot be booked over a scheduled class or for a past date", async () => { const l = await lesson(await w.staff("faculty"), "16:00", "17:00"); const book = (on_date: string, starts: string, ends: string) => submit(registrar, bookRoom, { room_id: l.room, title: "Talk", on_date, starts, ends }); expect((await book(date, "16:30", "17:30")).error).toMatch(/recurring timetable/); expect((await book(date, "17:00", "18:00")).ok).toBe(true); expect((await book(day(-3), "10:00", "11:00")).fields.on_date).toBeTruthy(); });
});
