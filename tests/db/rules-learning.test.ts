import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => import("./helpers/session"));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
import { addResource, createAssignment, gradeSubmission, releaseGrades, removeResource, setAssignmentStatus, submitAssignment } from "@/lib/learning-actions";
import type { TenantAuth } from "@/lib/auth/session";
import { submit } from "./helpers/session";
import { closeWorlds, makeWorld, type World } from "./helpers/world";

let w: World, teacher: TenantAuth, otherTeacher: TenantAuth, sec: Awaited<ReturnType<World["section"]>>;
beforeAll(async () => { w = await makeWorld(); teacher = await w.staff("faculty"); otherTeacher = await w.staff("faculty"); sec = await w.section(teacher); });
afterAll(async () => { await closeWorlds(); });
const FUTURE = "2099-01-31T23:59", PAST = "2020-01-31T23:59";
const create = (over: Record<string, string | number | null> = {}, who = teacher) => submit(who, createAssignment, { section_id: sec.id, title: "Essay", due_at: FUTURE, max_marks: 10, ...over });
/** Creates (and by default publishes) an assignment, returning its id. */
async function assignment(over: Record<string, string | number | null> = {}, publish = true) {
  const r = await create(over); if (!r.redirect) throw new Error(r.error || "not created"); const id = r.redirect.split("/").pop()!;
  if (publish) { const p = await submit(teacher, setAssignmentStatus, { id, status: "published", version: 1 }); if (!p.ok) throw new Error(p.error); } return id;
}
async function learner() { const st = await w.student(); await w.register(st, sec); return { ...st, auth: await w.login(st) }; }
const answer = (who: TenantAuth, id: string, text: string | null = "My answer") => submit(who, submitAssignment, { assignment_id: id, text_answer: text });
const subsOf = (id: string) => w.db((tx) => tx.q<{ id: string; attempt: number; late: boolean; score: number | null }>("select id, attempt, late, score::float from submissions where assignment_id=$1 order by attempt", [id]));

describe("setting an assignment", () => {
  it("rubric criteria must add up to the maximum marks and be well-formed", async () => {
    expect((await create({ rubric: "Content | 5\nStyle | 4" })).error).toMatch(/add up to 9 but the assignment is out of 10/);
    expect((await create({ rubric: "Content 5" })).fields.rubric).toBeTruthy();
    expect((await create({ rubric: "Content | 6\nStyle | 4" })).redirect).toMatch(/^\/app\/learning\//);
  });
  it("a teacher cannot set work for someone else's section; the registrar can", async () => {
    expect((await create({}, otherTeacher)).error).toMatch(/sections you teach/);
    const registrar = await w.staff("registrar"); const both = { ...registrar, membership: { ...registrar.membership, permissions: [...registrar.membership.permissions, "assignments.manage"] } };
    expect((await create({}, both)).redirect).toBeTruthy();
  });
  it("the due time typed by the teacher is India time, whatever the server's time zone", async () => {
    const id = await assignment({ due_at: "2099-01-31T23:59" }, false);
    expect((await w.one<{ due_at: Date }>("select due_at from assignments where id=$1", [id])).due_at.toISOString()).toBe("2099-01-31T18:29:00.000Z");
  });
  it("publishing notifies enrolled students; a stale version is refused", async () => {
    const st = await learner(); const id = await assignment({}, false);
    expect((await submit(teacher, setAssignmentStatus, { id, status: "published", version: 1 })).ok).toBe(true);
    expect((await w.one<{ n: number }>("select count(*)::int n from notifications where user_id=$1 and title='New assignment'", [st.auth.user.id])).n).toBe(1);
    expect((await submit(teacher, setAssignmentStatus, { id, status: "closed", version: 1 })).error).toMatch(/changed by someone else/);
  });
});

describe("handing work in", () => {
  it("is refused for drafts, for closed work, for students not on the course and for empty answers", async () => {
    const st = await learner(); const draft = await assignment({}, false); expect((await answer(st.auth, draft)).error).toMatch(/not available/);
    const id = await assignment(); expect((await answer(st.auth, id, null)).fields.text_answer).toBeTruthy();
    const outsider = await w.login(await w.student()); expect((await answer(outsider, id)).error).toMatch(/not registered/);
    await submit(teacher, setAssignmentStatus, { id, status: "closed", version: 2 }); expect((await answer(st.auth, id)).error).toMatch(/closed/);
    expect(await subsOf(id)).toEqual([]);
  });
  it("after the deadline: refused, or accepted and marked late when the teacher allows it", async () => {
    const st = await learner(); expect((await answer(st.auth, await assignment({ due_at: PAST }))).error).toMatch(/deadline has passed/);
    const id = await assignment({ due_at: PAST, allow_late: "on" }); expect((await answer(st.auth, id)).message).toMatch(/late/); expect(await subsOf(id)).toMatchObject([{ attempt: 1, late: true }]);
  });
  it("resubmission only when allowed, and never once graded", async () => {
    const st = await learner(); const once = await assignment(); await answer(st.auth, once); expect((await answer(st.auth, once)).error).toMatch(/already submitted/);
    const many = await assignment({ allow_resubmit: "on" }); await answer(st.auth, many); expect((await answer(st.auth, many, "Better")).ok).toBe(true); const subs = await subsOf(many); expect(subs.map((s) => s.attempt)).toEqual([1, 2]);
    await submit(teacher, gradeSubmission, { id: subs[1]!.id, score: 8 }); expect((await answer(st.auth, many, "Again")).error).toMatch(/already been graded/);
  });
  it("a double click never stores two first attempts", async () => {
    const st = await learner(); const id = await assignment(); const r = await Promise.all([answer(st.auth, id), answer(st.auth, id)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1); expect(await subsOf(id)).toHaveLength(1);
  });
  it("staff cannot submit as a student", async () => { expect((await answer(teacher, await assignment())).error).toMatch(/permission/); });
});

describe("grading and release", () => {
  it("scores stay within the maximum; rubric scores are added up by the server", async () => {
    const st = await learner(); const plain = await assignment(); await answer(st.auth, plain); const [p] = await subsOf(plain);
    expect((await submit(teacher, gradeSubmission, { id: p!.id, score: 10.5 })).fields.score).toBeTruthy(); expect((await submit(teacher, gradeSubmission, { id: p!.id, score: 9.5 })).ok).toBe(true);
    const rub = await assignment({ rubric: "Content | 6\nStyle | 4" }); await answer(st.auth, rub); const [s] = await subsOf(rub);
    expect((await submit(teacher, gradeSubmission, { id: s!.id, score: 0, rubric_0: 7, rubric_1: 1 })).fields.rubric_0).toBeTruthy();
    await submit(teacher, gradeSubmission, { id: s!.id, score: 10, rubric_0: 5, rubric_1: 2.5 }); expect((await subsOf(rub))[0]!.score).toBe(7.5);
  });
  it("a blank rubric line is refused rather than silently scored as zero", async () => {
    const st = await learner(); const id = await assignment({ rubric: "Content | 6\nStyle | 4" }); await answer(st.auth, id); const [s] = await subsOf(id);
    expect((await submit(teacher, gradeSubmission, { id: s!.id, score: 0, rubric_0: 5, rubric_1: "" })).fields.rubric_1).toBeTruthy(); expect((await subsOf(id))[0]!.score).toBeNull();
  });
  it("another teacher cannot grade or release", async () => {
    const st = await learner(); const id = await assignment(); await answer(st.auth, id); const [s] = await subsOf(id);
    expect((await submit(otherTeacher, gradeSubmission, { id: s!.id, score: 5 })).error).toMatch(/sections you teach/); expect((await submit(otherTeacher, releaseGrades, { id })).error).toMatch(/sections you teach/);
  });
  it("grades are released only when every student's work is graded", async () => {
    const [a, b] = [await learner(), await learner()]; const id = await assignment(); await answer(a.auth, id); await answer(b.auth, id); const [first] = await subsOf(id);
    await submit(teacher, gradeSubmission, { id: first!.id, score: 5 }); expect((await submit(teacher, releaseGrades, { id })).error).toMatch(/1 submission\(s\) are not graded/);
    for (const s of await subsOf(id)) await submit(teacher, gradeSubmission, { id: s.id, score: 6 }); expect((await submit(teacher, releaseGrades, { id })).ok).toBe(true);
  });
  it("an earlier attempt that was replaced by a resubmission does not block release", async () => {
    const st = await learner(); const id = await assignment({ allow_resubmit: "on" }); await answer(st.auth, id); await answer(st.auth, id, "Better"); const [, latest] = await subsOf(id);
    await submit(teacher, gradeSubmission, { id: latest!.id, score: 9 }); expect(await submit(teacher, releaseGrades, { id })).toMatchObject({ ok: true });
  });
});

describe("course resources", () => {
  it("need a file or an http(s) link, and only the section's teacher may add or remove them", async () => {
    const add = (over: Record<string, string>, who = teacher) => submit(who, addResource, { section_id: sec.id, title: "Notes", ...over });
    expect((await add({})).fields.url).toBeTruthy(); expect((await add({ url: "javascript:alert(1)" })).fields.url).toBeTruthy(); expect((await add({ url: "https://example.edu/n" }, otherTeacher)).error).toMatch(/sections you teach/);
    expect((await add({ url: "https://example.edu/n" })).ok).toBe(true); const { id } = await w.one<{ id: string }>("select id from course_resources where section_id=$1", [sec.id]);
    expect((await submit(otherTeacher, removeResource, { id })).error).toMatch(/sections you teach/); expect((await submit(teacher, removeResource, { id })).ok).toBe(true);
  });
});
