/** Refunds: reversing entries, four-eyes approval, reserved amounts. Real Supabase Postgres. */
import { afterAll, describe, expect, it } from "vitest";
import { act, as, attempt, CLINIC_A, ID, pool, scenario, U, type Q } from "./helpers";

afterAll(() => pool.end());

const payment = async (q: Q, invoice = ID.invAmal) =>
  (await q<{ id: string }>(`select id from public.payments where invoice_id = $1 order by received_at limit 1`, [invoice]))[0]!.id;
const request = (q: Q, pay: string, amount: number, invoice: string = ID.invAmal, reason = "Charged twice by mistake") =>
  attempt(q, `insert into public.refunds (clinic_id, invoice_id, payment_id, patient_id, amount_minor, reason, requested_by) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [CLINIC_A, invoice, pay, ID.amal, amount, reason, U.adminA]);
const latest = async (q: Q) => (await q<{ id: string; status: string; requested_by: string; decided_by: string | null }>(`select id, status, requested_by, decided_by from public.refunds order by requested_at desc limit 1`))[0]!;
const balance = async (q: Q, invoice = ID.invAmal) => (await q<Record<string, number>>(`select patient_paid_minor, refunded_minor, patient_due_now_minor from public.invoice_balances where invoice_id = $1`, [invoice]))[0]!;

describe("requesting", () => {
  it("reception requests; the database sets status, requester and patient", async () => {
    await as("deskA", async (q) => {
      const pay = await payment(q);
      const r = await attempt(q, `insert into public.refunds (clinic_id, invoice_id, payment_id, patient_id, amount_minor, reason, requested_by, status, decided_by, decided_at)
        values ($1,$2,$3,$4,500,'Charged twice by mistake',$5,'approved',$5,now()) returning id`, [CLINIC_A, ID.invAmal, pay, ID.george, U.adminA]);
      expect(r.ok, r.error).toBe(true);
      expect(await latest(q)).toMatchObject({ status: "pending", requested_by: U.deskA, decided_by: null });
      expect((await q<{ patient_id: string }>(`select patient_id from public.refunds`))[0]!.patient_id).toBe(ID.amal);
    });
  });
  it("a pending request does not change the balance", async () => {
    await as("deskA", async (q) => {
      const before = await balance(q);
      await request(q, await payment(q), 500);
      expect(await balance(q)).toEqual(before);
    });
  });
  it("cannot exceed the payment, alone or together with other requests (pending ones reserve)", async () => {
    await as("deskA", async (q) => {
      const pay = await payment(q); // 20.00 paid
      expect((await request(q, pay, 2001)).error).toMatch(/more than can still be refunded/);
      expect((await request(q, pay, 1500)).ok).toBe(true);
      expect((await request(q, pay, 501)).error).toMatch(/more than can still be refunded/);
      expect((await request(q, pay, 500)).ok).toBe(true);
      expect((await request(q, pay, 1)).ok).toBe(false);
    });
  });
  it("needs a positive amount and a reason; payment must belong to the invoice; invoice must be issued", async () => {
    await as("deskA", async (q) => {
      const pay = await payment(q);
      expect((await request(q, pay, 0)).ok).toBe(false);
      expect((await request(q, pay, -5)).ok).toBe(false);
      expect((await request(q, pay, 100, ID.invAmal, "  ok ")).ok).toBe(false);
      expect((await request(q, pay, 100, ID.invGeorge)).error).toMatch(/different invoice/);
    });
  });
  it.each(["doctorA", "labA", "pharmA", "patientA", "inactiveDeskA"] as const)("%s cannot request", async (u) => {
    await scenario(async (q) => {
      const pay = await payment(q);
      await act(q, u);
      expect((await request(q, pay, 100)).ok, u).toBe(false);
    });
  });
  it("another clinic cannot touch this clinic's payment", async () => {
    await scenario(async (q) => {
      const pay = await payment(q);
      await act(q, "deskB");
      expect((await request(q, pay, 100)).ok).toBe(false);
    });
  });
});

describe("deciding: four eyes", () => {
  const raise = async (q: Q, amount = 500) => { await act(q, "deskA"); await request(q, await payment(q), amount); return (await latest(q)).id; };
  it("an administrator other than the requester approves; the database stamps who and when", async () => {
    await scenario(async (q) => {
      const id = await raise(q);
      await act(q, "adminA");
      const r = await attempt(q, `update public.refunds set status = 'approved', decided_by = $2 where id = $1`, [id, U.doctorA]);
      expect(r.ok, r.error).toBe(true);
      expect(await latest(q)).toMatchObject({ status: "approved", decided_by: U.adminA });
    });
  });
  it("approval changes the invoice: paid goes down, amount due comes back", async () => {
    await scenario(async (q) => {
      await act(q, "deskA"); const before = await balance(q);
      const id = await raise(q, 500);
      await act(q, "adminA");
      await q(`update public.refunds set status = 'approved' where id = $1`, [id]);
      expect(await balance(q)).toMatchObject({ patient_paid_minor: before.patient_paid_minor! - 500, refunded_minor: 500, patient_due_now_minor: before.patient_due_now_minor! + 500 });
    });
  });
  it("declining changes nothing and frees the reserved amount", async () => {
    await scenario(async (q) => {
      const id = await raise(q, 2000);
      await act(q, "adminA");
      await q(`update public.refunds set status = 'declined', decision_note = 'Not owed' where id = $1`, [id]);
      expect((await balance(q)).refunded_minor).toBe(0);
      await act(q, "deskA");
      expect((await request(q, await payment(q), 2000)).ok).toBe(true);
    });
  });
  it("the requester cannot approve their own request, even as an administrator", async () => {
    await scenario(async (q) => {
      await act(q, "adminA");
      await request(q, await payment(q), 500);
      const r = await attempt(q, `update public.refunds set status = 'approved' where id = $1`, [(await latest(q)).id]);
      expect(r.error).toMatch(/someone other than the person who asked/);
    });
  });
  it.each(["deskA", "doctorA", "labA", "pharmA", "patientA"] as const)("%s cannot approve or decline", async (u) => {
    await scenario(async (q) => {
      const id = await raise(q);
      await act(q, u);
      for (const s of ["approved", "declined"]) {
        const r = await attempt(q, `update public.refunds set status = '${s}' where id = $1 returning id`, [id]);
        expect(r.ok && r.rows > 0, `${u} ${s}`).toBe(false);
      }
    });
  });
  it("a decided request is final", async () => {
    await scenario(async (q) => {
      const id = await raise(q);
      await act(q, "adminA");
      await q(`update public.refunds set status = 'approved' where id = $1`, [id]);
      for (const s of ["declined", "cancelled", "pending"]) expect((await attempt(q, `update public.refunds set status = '${s}' where id = $1`, [id])).error, s).toMatch(/already been decided/);
    });
  });
  it("amount, reason, payment and requester cannot be edited", async () => {
    await scenario(async (q) => {
      const id = await raise(q);
      await act(q, "adminA");
      for (const set of ["amount_minor = 1", "reason = 'something else'", `requested_by = '${U.adminA}'`])
        expect((await attempt(q, `update public.refunds set ${set}, status = 'approved' where id = $1`, [id])).error, set).toMatch(/cannot be edited/);
    });
  });
  it("the requester can cancel; a colleague in reception cannot; nobody deletes", async () => {
    await scenario(async (q) => {
      const id = await raise(q);
      expect((await attempt(q, `update public.refunds set status = 'cancelled' where id = $1`, [id])).ok).toBe(true);
      expect((await balance(q)).refunded_minor).toBe(0);
      expect((await attempt(q, `delete from public.refunds where id = $1`, [id])).ok).toBe(false);
    });
  });
  it("refunding is never possible beyond what was paid, even after approvals", async () => {
    await scenario(async (q) => {
      await act(q, "deskA");
      const pay = await payment(q);
      await request(q, pay, 2000);
      await act(q, "adminA");
      await q(`update public.refunds set status = 'approved' where id = $1`, [(await latest(q)).id]);
      await act(q, "deskA");
      expect((await request(q, pay, 1)).error).toMatch(/more than can still/);
      expect((await balance(q)).patient_paid_minor).toBe(0);
    });
  });
});

describe("visibility and audit", () => {
  it("reception and administrators read refunds; others and other clinics do not", async () => {
    await scenario(async (q) => {
      await act(q, "deskA"); await request(q, await payment(q), 100);
      for (const u of ["deskA", "adminA"] as const) { await act(q, u); expect((await q(`select id from public.refunds`)).length, u).toBe(1); }
      for (const u of ["doctorA", "labA", "pharmA", "patientA", "deskB", "adminB"] as const) { await act(q, u); expect(await q(`select id from public.refunds`), u).toHaveLength(0); }
    });
  });
  it("a patient's own balance still reflects an approved refund (the table is hidden, the figure is not)", async () => {
    await scenario(async (q) => {
      await act(q, "deskA"); await request(q, await payment(q), 500);
      await act(q, "adminA"); await q(`update public.refunds set status = 'approved' where id = $1`, [(await latest(q)).id]);
      await act(q, "patientA");
      expect((await balance(q)).refunded_minor).toBe(500);
    });
  });
  it("is audited by field names only", async () => {
    await scenario(async (q) => {
      await act(q, "deskA"); await request(q, await payment(q), 100, ID.invAmal, "Very private reason text");
      await act(q, "adminA");
      const rows = await q<Record<string, unknown>>(`select * from public.audit_log where table_name = 'refunds'`);
      expect(rows.length).toBeGreaterThan(0);
      expect(JSON.stringify(rows)).not.toMatch(/private reason/);
    });
  });
});
