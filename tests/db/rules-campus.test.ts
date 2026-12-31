import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { applyPlacement, assignTransport, decideHostel, issueBook, markFinePaid, removeTransport, requestHostel, returnBook } from "@/lib/campus-actions";
import type { TenantAuth } from "@/lib/auth/session";
import { submit } from "./helpers/session";
import { closeWorlds, day, makeWorld, type World } from "./helpers/world";

let w: World, ops: TenantAuth, seq = 0;
beforeAll(async () => { w = await makeWorld(); ops = await w.staff("campus_ops"); });
afterAll(async () => { await closeWorlds(); });

describe("library", () => {
  const book = (copies = 5) => w.insert("library_items", { accession_no: `A${++seq}`, title: "Book", copies, available: copies });
  const issue = (item: string, no: string, days = 14) => submit(ops, issueBook, { item_id: item, student_no: no, days });
  const loan = (st: { id: string }) => w.one<{ id: string; fine_minor: number; fine_paid: boolean; returned_on: string | null }>("select id, fine_minor, fine_paid, returned_on from library_loans where student_id=$1", [st.id]);
  const available = async (item: string) => (await w.one<{ available: number }>("select available from library_items where id=$1", [item])).available;
  it("issuing takes a copy and returning puts it back; the number is matched whatever its case", async () => {
    const st = await w.student(), b = await book(2); expect((await issue(b, st.no.toLowerCase())).ok).toBe(true); expect(await available(b)).toBe(1);
    const l = await loan(st); expect((await submit(ops, returnBook, { id: l.id })).message).toBe("Returned."); expect(await available(b)).toBe(2);
    expect((await submit(ops, returnBook, { id: l.id })).error).toMatch(/already closed/); expect(await available(b)).toBe(2);
  });
  it("is refused for unknown or inactive students and when no copy is left", async () => {
    const b = await book(1); expect((await issue(b, "NOPE")).fields.student_no).toBeTruthy(); expect((await issue(b, (await w.student("withdrawn")).no)).error).toMatch(/not an active student/);
    expect((await issue(b, (await w.student()).no)).ok).toBe(true); expect((await issue(b, (await w.student()).no)).error).toMatch(/No copy/);
  });
  it("a student may hold five books, not six", async () => {
    const st = await w.student(), b = await book(10); for (let i = 0; i < 5; i++) expect((await issue(b, st.no)).ok).toBe(true); expect((await issue(b, st.no)).error).toMatch(/limit/); expect(await available(b)).toBe(5);
  });
  it("the limit holds when two counters issue at the same moment", async () => {
    for (let round = 0; round < 8; round++) { // repeated: a single round can pass by luck of timing
      const st = await w.student(), b = await book(20); for (let i = 0; i < 4; i++) await issue(b, st.no); const items = [await book(), await book(), await book()];
      const r = await Promise.all(items.map((x) => issue(x, st.no))); expect(r.filter((x) => x.ok)).toHaveLength(1);
    }
  });
  it("an overdue book blocks further loans; the fine is ₹5 a day and can be collected once", async () => {
    const st = await w.student(), b = await book(); await issue(b, st.no); await w.exec("update library_loans set due_on=current_date - 3 where student_id=$1", [st.id]);
    expect((await issue(await book(), st.no)).error).toMatch(/overdue/); const { id } = await loan(st);
    expect((await submit(ops, markFinePaid, { id })).error).toMatch(/Nothing to collect/);
    expect((await submit(ops, returnBook, { id })).message).toMatch(/3 day\(s\) late. Fine ₹15 \(unpaid\)/); expect(await loan(st)).toMatchObject({ fine_minor: 1500, fine_paid: false });
    expect((await submit(ops, markFinePaid, { id })).ok).toBe(true); expect((await submit(ops, markFinePaid, { id })).error).toMatch(/Nothing to collect/);
  });
  it("a book returned on its due date carries no fine", async () => { const st = await w.student(); await issue(await book(), st.no); await w.exec("update library_loans set due_on=current_date where student_id=$1", [st.id]); expect((await submit(ops, returnBook, { id: (await loan(st)).id })).message).toBe("Returned."); });
  it("needs the campus permission", async () => { expect((await submit(await w.staff("faculty"), issueBook, { item_id: await book(), student_no: "x", days: 1 })).error).toMatch(/permission/); });
});

describe("hostel", () => {
  const room = (capacity: number) => w.insert("hostel_rooms", { block: "A", room_no: String(++seq), capacity });
  const ask = (r: string, no: string) => submit(ops, requestHostel, { room_id: r, student_no: no });
  const decide = (id: string, decision: string, reason?: string) => submit(ops, decideHostel, { id, decision, reason });
  const alloc = (st: { id: string }) => w.one<{ id: string; status: string }>("select id, status from hostel_allocations where student_id=$1 order by created_at desc limit 1", [st.id]);
  const occupied = async (r: string) => (await w.one<{ occupied: number }>("select occupied from hostel_rooms where id=$1", [r])).occupied;
  it("a full room refuses approval and leaves the request pending; vacating frees the bed", async () => {
    const r = await room(1), a = await w.student(), b = await w.student(); await ask(r, a.no); await ask(r, b.no); const [x, y] = [await alloc(a), await alloc(b)];
    expect((await decide(x.id, "approved")).ok).toBe(true); expect((await decide(y.id, "approved")).error).toMatch(/full/); expect((await alloc(b)).status).toBe("requested"); expect(await occupied(r)).toBe(1);
    expect((await decide(x.id, "vacated")).ok).toBe(true); expect(await occupied(r)).toBe(0); expect((await decide(y.id, "approved")).ok).toBe(true);
  });
  it("two approvals racing for the last bed: one wins", async () => {
    const r = await room(1), a = await w.student(), b = await w.student(); await ask(r, a.no); await ask(r, b.no); const ids = [(await alloc(a)).id, (await alloc(b)).id];
    const res = await Promise.all(ids.map((id) => decide(id, "approved"))); expect(res.filter((x) => x.ok)).toHaveLength(1); expect(await occupied(r)).toBe(1);
  });
  it("one live request per student; a rejection needs a reason and lets them ask again", async () => {
    const r = await room(2), st = await w.student(); await ask(r, st.no); expect((await ask(r, st.no)).error).toMatch(/already has/); const { id } = await alloc(st);
    expect((await decide(id, "rejected")).fields.reason).toBeTruthy(); expect((await decide(id, "rejected", "Outside the catchment rule")).ok).toBe(true); expect((await ask(r, st.no)).ok).toBe(true);
  });
  it("only sensible transitions are allowed", async () => { const r = await room(2), st = await w.student(); await ask(r, st.no); const { id } = await alloc(st); expect((await decide(id, "vacated")).error).toMatch(/cannot be marked/); await decide(id, "approved"); expect((await decide(id, "approved")).error).toMatch(/cannot be marked/); expect(await occupied(r)).toBe(1); });
  it("a student who has left cannot be given a room", async () => { expect((await ask(await room(2), (await w.student("withdrawn")).no)).error).toMatch(/not an active student/); });
});

describe("transport", () => {
  const route = (capacity: number) => w.insert("transport_routes", { name: `Route ${++seq}`, capacity }); const put = (r: string, no: string) => submit(ops, assignTransport, { route_id: r, student_no: no });
  it("respects capacity and one route per student", async () => {
    const r = await route(1), r2 = await route(5), a = await w.student(), b = await w.student(); expect((await put(r, a.no)).ok).toBe(true); expect((await put(r, b.no)).error).toMatch(/full/); expect((await put(r2, a.no)).error).toMatch(/already has a transport route/);
    await submit(ops, removeTransport, { route_id: r, student_id: a.id }); expect((await put(r, b.no)).ok).toBe(true);
  });
  it("the last seat goes to one of two simultaneous requests", async () => { for (let round = 0; round < 8; round++) { const r = await route(1), a = await w.student(), b = await w.student(); const x = await Promise.all([put(r, a.no), put(r, b.no)]); expect(x.filter((y) => y.ok)).toHaveLength(1); } });
  it("one student cannot end up on two routes when both are assigned at once", async () => { for (let round = 0; round < 8; round++) { const a = await w.student(), routes = [await route(5), await route(5)]; const x = await Promise.all(routes.map((r) => put(r, a.no))); expect(x.filter((y) => y.ok)).toHaveLength(1); } });
  it("a student who has left cannot be assigned", async () => { expect((await put(await route(5), (await w.student("withdrawn")).no)).error).toMatch(/not an active student/); });
});

describe("placements", () => {
  const job = async (o: Record<string, unknown> = {}) => w.insert("placement_opportunities", { company_id: await w.insert("placement_companies", { name: `Co ${++seq}` }), title: "Engineer", deadline: day(10), min_cgpa: 0, ...o });
  const apply = (id: string, no: string) => submit(ops, applyPlacement, { opportunity_id: id, student_no: no });
  it("checks the CGPA from published results", async () => {
    const j = await job({ min_cgpa: 7 }), none = await w.student(), low = await w.student(), ok = await w.student(); await w.result(low, { points: 5 }); await w.result(ok, { points: 7 });
    expect((await apply(j, none.no)).error).toMatch(/no published CGPA/); expect((await apply(j, low.no)).error).toMatch(/has 5/); expect((await apply(j, ok.no)).ok).toBe(true);
  });
  it("is refused when closed or past the deadline", async () => { const st = await w.student(); expect((await apply(await job({ status: "closed" }), st.no)).error).toMatch(/not open/); expect((await apply(await job({ deadline: day(-2) }), st.no)).error).toMatch(/deadline has passed/); });
  it("a second application says so instead of claiming it was recorded", async () => { const j = await job(), st = await w.student(); expect((await apply(j, st.no)).ok).toBe(true); expect((await apply(j, st.no)).error).toMatch(/already applied/); });
  it("a student who has left cannot apply", async () => { expect((await apply(await job(), (await w.student("withdrawn")).no)).error).toMatch(/not an active student/); });
});
