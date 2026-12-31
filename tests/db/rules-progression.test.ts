import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { approveGraduation, awardGraduation, decideProgression, openGraduationReview } from "@/lib/progression-actions";
import { changeStudentStatus, issueClearance } from "@/lib/students-actions";
import type { TenantAuth } from "@/lib/auth/session";
import { submit } from "./helpers/session";
import { closeWorlds, day, makeWorld, type World } from "./helpers/world";

let w: World, registrar: TenantAuth, exams: TenantAuth;
beforeAll(async () => { w = await makeWorld({ creditsRequired: 4 }); registrar = await w.staff("registrar"); exams = await w.staff("exam_controller"); });
afterAll(async () => { await closeWorlds(); });
type Student = Awaited<ReturnType<World["student"]>>;
const decide = (st: Student, decision: string, reason?: string) => submit(registrar, decideProgression, { student_id: st.id, term_id: w.term, decision, reason });
const open = (st: Student, who = registrar) => submit(who, openGraduationReview, { student_id: st.id });
const grad = (st: Student) => w.one<{ id: string; status: string; blockers: string[]; award_reference: string | null }>("select id, status, blockers, award_reference from graduations where student_id=$1", [st.id]);
/** Enough credits, nothing owed. */
async function ready() { const st = await w.student(); await w.result(st); return st; }
async function approved() { const st = await ready(); await open(st); const g = await grad(st); const r = await submit(exams, approveGraduation, { id: g.id }); if (!r.ok) throw new Error(r.error); return { st, id: g.id }; }

describe("progression", () => {
  it("a clean promotion needs no reason; hold, repeat and detain do", async () => {
    const st = await ready(); expect((await decide(st, "promote")).ok).toBe(true); for (const d of ["hold", "repeat_term", "detain"]) expect((await decide(st, d)).fields.reason).toBeTruthy(); expect((await decide(st, "hold", "Fee dispute pending")).ok).toBe(true);
    expect(await w.one("select count(*)::int n, min(decision) d from progression_decisions where student_id=$1", [st.id])).toEqual({ n: 1, d: "hold" });
  });
  it("cannot promote while a result is withheld or incomplete", async () => { for (const outcome of ["withheld", "incomplete"]) { const st = await w.student(); const s = await w.result(st, { outcome }); const r = await decide(st, "promote", "Promote anyway please"); expect(r.error).toContain(s.code); } });
  it("backlogs need a reason; absent counts as a backlog", async () => { for (const outcome of ["fail", "absent"]) { const st = await w.student(); const s = await w.result(st, { outcome }); expect((await decide(st, "promote")).error).toContain(s.code); expect((await decide(st, "promote", "Within the two-backlog allowance")).ok).toBe(true); } });
});

describe("graduation", () => {
  it("lists every blocker: credits, fees, library, hostel", async () => {
    const st = await w.student(); await w.owes(st, 250_00); const item = await w.insert("library_items", { accession_no: "G1", title: "B", copies: 1, available: 0 }); await w.insert("library_loans", { item_id: item, student_id: st.id, due_on: day(5) });
    const room = await w.insert("hostel_rooms", { block: "G", room_no: "1", capacity: 1, occupied: 1 }); await w.insert("hostel_allocations", { room_id: room, student_id: st.id, status: "approved" });
    expect((await open(st)).message).toContain("4 blocker(s)"); const g = await grad(st); expect(g.status).toBe("blocked"); expect(g.blockers.join(" ")).toMatch(/Credits earned 0 of 4.*₹250.*library.*Hostel/);
  });
  it("the person who opened the review cannot approve it", async () => { const st = await ready(); await open(st, exams); const g = await grad(st); expect((await submit(exams, approveGraduation, { id: g.id })).error).toMatch(/different person/); expect((await grad(st)).status).toBe("review"); });
  it("approval re-checks: a fee raised after the review blocks it, and the record shows why", async () => {
    const st = await ready(); await open(st); await w.owes(st, 100_00); const { id } = await grad(st); expect((await submit(exams, approveGraduation, { id })).error).toMatch(/Outstanding fees/);
    const g = await grad(st); expect(g.status).toBe("blocked"); expect(g.blockers.join()).toMatch(/Outstanding fees ₹100/); await w.pays(st, 100_00); expect((await submit(exams, approveGraduation, { id })).ok).toBe(true);
  });
  it("only an approved review can be awarded, once; the award closes the enrolment", async () => {
    const st = await ready(); await open(st); const { id } = await grad(st); expect((await submit(exams, awardGraduation, { id })).error).toMatch(/Only an approved/); await submit(exams, approveGraduation, { id });
    expect((await submit(exams, awardGraduation, { id })).message).toMatch(/AWD-\d{4}-\d{5}/); expect((await submit(exams, awardGraduation, { id })).error).toMatch(/Only an approved/);
    expect(await w.one("select s.status, e.status as enrolment, e.ends_on is not null as ended from students s join enrolments e on e.student_id=s.id where s.id=$1", [st.id])).toEqual({ status: "graduated", enrolment: "graduated", ended: true });
  });
  it("the award re-checks too: a library book borrowed after approval stops it", async () => {
    const { st, id } = await approved(); const item = await w.insert("library_items", { accession_no: "G2", title: "B", copies: 1, available: 0 }); await w.insert("library_loans", { item_id: item, student_id: st.id, due_on: day(5) });
    expect((await submit(exams, awardGraduation, { id })).error).toMatch(/library/); expect((await w.one<{ status: string }>("select status from students where id=$1", [st.id])).status).toBe("active"); expect((await grad(st)).status).toBe("blocked");
  });
  it("awards made at the same moment get different references", async () => {
    const list = [await approved(), await approved(), await approved(), await approved()]; const r = await Promise.all(list.map((x) => submit(exams, awardGraduation, { id: x.id }))); expect(r.map((x) => x.error)).toEqual(["", "", "", ""]);
    expect(new Set(await Promise.all(list.map(async (x) => (await grad(x.st)).award_reference))).size).toBe(4);
  });
  it("faculty can neither open nor approve", async () => { const f = await w.staff("faculty"); const st = await ready(); expect((await open(st, f)).error).toMatch(/permission/); await open(st); expect((await submit(f, approveGraduation, { id: (await grad(st)).id })).error).toMatch(/permission/); });
});

describe("leaving and clearance", () => {
  it("clearance reports exactly what is outstanding", async () => {
    const st = await w.student(); const issue = () => submit(registrar, issueClearance, { student_id: st.id, purpose: "transfer" }); expect((await issue()).message).toMatch(/^Cleared/); await w.owes(st, 50_00); expect((await issue()).message).toMatch(/Blocked: Outstanding fees ₹50/);
    expect((await w.db((tx) => tx.q<{ status: string }>("select status from clearances where student_id=$1 order by created_at", [st.id]))).map((x) => x.status)).toEqual(["cleared", "blocked"]);
  });
  it("withdrawing frees the seat, hostel bed and transport, keeps the debt and tells finance", async () => {
    const fin = await w.staff("finance"); const st = await w.student(), s = await w.section(); await w.register(st, s); await w.owes(st, 75_00);
    const room = await w.insert("hostel_rooms", { block: "W", room_no: "1", capacity: 1, occupied: 1 }); await w.insert("hostel_allocations", { room_id: room, student_id: st.id, status: "approved" });
    const route = await w.insert("transport_routes", { name: "W", capacity: 1 }); await w.exec("insert into transport_assignments(tenant_id, route_id, student_id) values ($1,$2,$3)", [w.tenantId, route, st.id]);
    expect((await submit(registrar, changeStudentStatus, { id: st.id, status: "withdrawn", reason: "Moved to another city" })).message).toMatch(/₹75/);
    expect(await w.one("select (select enrolled from sections where id=$1) seats, (select occupied from hostel_rooms where id=$2) beds, (select count(*)::int from transport_assignments where student_id=$3) bus, (select status from enrolments where student_id=$3) enrolment, (select dues_minor from clearances where student_id=$3) dues, (select count(*)::int from notifications where user_id=$4) told", [s.id, room, st.id, fin.user.id])).toEqual({ seats: 0, beds: 0, bus: 0, enrolment: "withdrawn", dues: 7500, told: 1 });
  });
});
