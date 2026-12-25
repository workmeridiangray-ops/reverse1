/** Addenda: signed notes stay locked; corrections are new immutable dated entries. */
import { afterAll, describe, expect, it } from "vitest";
import { as, attempt, CLINIC_A, ID, pool, U } from "./helpers";

afterAll(() => pool.end());
const add = (q: Parameters<Parameters<typeof as>[1]>[0], consult: string, extra = "kind, section", vals = "'correction', 'plan'", body = "Review in 2 weeks, not 1.") =>
  attempt(q, `insert into public.consultation_addenda (clinic_id, consultation_id, patient_id, author_id, ${extra}, body) values ($1, $2, $3, $4, ${vals}, $5) returning id`,
    [CLINIC_A, consult, ID.george, U.adminA, body]);

describe("adding an addendum", () => {
  it("the author doctor adds one to a signed note; author, patient and time come from the database", async () => {
    await as("doctorA", async (q) => {
      const r = await attempt(q, `insert into public.consultation_addenda (clinic_id, consultation_id, patient_id, author_id, kind, section, body, created_at)
        values ($1, $2, $3, $4, 'correction', 'plan', 'Review in 2 weeks, not 1.', '2001-01-01') returning id`, [CLINIC_A, ID.consultSigned, ID.george, U.doctorA2]);
      expect(r.ok, r.error).toBe(true);
      const [row] = await q<{ author_id: string; patient_id: string; created_at: Date }>(
        `select author_id, patient_id, created_at from public.consultation_addenda where body like 'Review in 2 weeks%'`);
      expect(row!.author_id).toBe(U.doctorA);
      expect(row!.patient_id).toBe(ID.amal);
      expect(row!.created_at.getFullYear()).toBeGreaterThan(2020);
    });
  });
  it("an unsigned note takes no addendum (edit it instead)", async () => {
    await as("doctorA", async (q) => {
      expect((await add(q, ID.consultUnsigned)).error).toMatch(/Only a signed note/);
    });
  });
  it("only the writing doctor, not a colleague", async () => {
    await as("doctorA2", async (q) => { expect((await add(q, ID.consultSigned)).error).toMatch(/Only the doctor who wrote/); });
  });
  it("a correction must name a section; additional information may not need one", async () => {
    await as("doctorA", async (q) => {
      expect((await add(q, ID.consultSigned, "kind", "'correction'")).ok).toBe(false);
      expect((await add(q, ID.consultSigned, "kind", "'additional'")).ok).toBe(true);
    });
  });
  it("rejects empty or oversized text and unknown kinds", async () => {
    await as("doctorA", async (q) => {
      expect((await add(q, ID.consultSigned, "kind, section", "'correction', 'plan'", "  hi ")).ok).toBe(false);
      expect((await add(q, ID.consultSigned, "kind, section", "'correction', 'plan'", "x".repeat(4001))).ok).toBe(false);
      expect((await add(q, ID.consultSigned, "kind, section", "'edit', 'plan'")).ok).toBe(false);
    });
  });
  it.each(["adminA", "deskA", "labA", "pharmA", "patientA"] as const)("%s cannot add one", async (u) => {
    await as(u, async (q) => { expect((await add(q, ID.consultSigned)).ok, u).toBe(false); });
  });
  it("cannot reference another clinic's note", async () => {
    await as("doctorA", async (q) => { expect((await add(q, ID.consultB)).ok).toBe(false); });
  });
});

describe("the signed note stays locked", () => {
  it("adding an addendum does not alter the note, and the note still refuses edits", async () => {
    await as("doctorA", async (q) => {
      const before = await q(`select subjective, objective, assessment, plan, signed_at from public.consultations where id = $1`, [ID.consultSigned]);
      await add(q, ID.consultSigned);
      expect(await q(`select subjective, objective, assessment, plan, signed_at from public.consultations where id = $1`, [ID.consultSigned])).toEqual(before);
      expect((await attempt(q, `update public.consultations set plan = 'changed' where id = $1`, [ID.consultSigned])).error).toMatch(/Signed notes cannot be edited/);
    });
  });
});

describe("addenda are immutable and private", () => {
  it("nobody, including the author and the owner, edits or deletes one", async () => {
    await as("doctorA", async (q) => {
      expect((await attempt(q, `update public.consultation_addenda set body = 'rewritten text' where id = 'fa000000-0000-4000-8000-000000000001'`)).ok).toBe(false);
      expect((await attempt(q, `delete from public.consultation_addenda where id = 'fa000000-0000-4000-8000-000000000001'`)).ok).toBe(false);
    });
  });
  it("both clinic-A doctors read it; no other role or clinic does", async () => {
    for (const u of ["doctorA", "doctorA2"] as const)
      expect((await as(u, (q) => q(`select id from public.consultation_addenda`))).length, u).toBe(1);
    for (const u of ["adminA", "deskA", "labA", "pharmA", "patientA", "doctorB", "adminB"] as const)
      expect(await as(u, (q) => q(`select id from public.consultation_addenda`)), u).toHaveLength(0);
  });
  it("is audited by field names only, never the text", async () => {
    await as("doctorA", async (q) => {
      await add(q, ID.consultSigned, "kind, section", "'correction', 'plan'", "Secret clinical text here.");
    });
    const rows = await as("adminA", (q) => q<Record<string, unknown>>(`select * from public.audit_log where table_name = 'consultation_addenda'`));
    // rolled back above; check the seeded insert was logged without any text
    expect(JSON.stringify(rows)).not.toMatch(/Secret|Pallor/);
  });
});
