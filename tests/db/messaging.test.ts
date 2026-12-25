/** Patient messaging: lanes, urgency set by the database, rate limits, immutability, isolation. */
import { afterAll, describe, expect, it } from "vitest";
import { act, as, attempt, CLINIC_A, pool, scenario, U, type Q } from "./helpers";

afterAll(() => pool.end());

const T_ADMIN = "fb000000-0000-4000-8000-000000000001";
const T_MED = "fb000000-0000-4000-8000-000000000002";
const T_B = "fb000000-0000-4000-8000-000000000003";
const start = async (q: Q, cat = "admin", subject = "Appointment", body = "Can I move it?") =>
  (await attempt(q, `select public.start_message_thread($1, $2, $3) as id`, [cat, subject, body]));
const send = (q: Q, thread: string, body = "Thanks") =>
  attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values ($1, $2, $3, 'doctor', $4) returning id`,
    [CLINIC_A, thread, "a0000000-0000-4000-8000-000000000001", body]);
const thread = async (q: Q, id: string) =>
  (await q<{ urgent: boolean; awaiting: string; status: string; waiting_since: Date | null }>(`select urgent, awaiting, status, waiting_since from public.message_threads where id = $1`, [id]))[0]!;

describe("who sees what (lanes)", () => {
  it("administrative lane: reception and administrators; medical lane: doctors only", async () => {
    const seen = async (u: Parameters<typeof as>[0]) => as(u, (q) => q<{ id: string }>(`select id from public.message_threads`)).then((r) => r.map((x) => x.id).sort());
    expect(await seen("deskA")).toEqual([T_ADMIN]);
    expect(await seen("adminA")).toEqual([T_ADMIN]);
    expect(await seen("doctorA")).toEqual([T_MED]);
    expect(await seen("doctorA2")).toEqual([T_MED]);
    expect(await seen("patientA")).toEqual([T_ADMIN, T_MED].sort());
    for (const u of ["labA", "pharmA", "inactiveDeskA", "patientB"] as const) expect(await seen(u), u).toEqual(u === "patientB" ? [T_B] : []);
  });
  it("messages follow the same lanes; the administrator never reads a medical message", async () => {
    expect((await as("adminA", (q) => q(`select id from public.messages where thread_id = $1`, [T_MED]))).length).toBe(0);
    expect((await as("deskA", (q) => q(`select id from public.messages where thread_id = $1`, [T_MED]))).length).toBe(0);
    expect((await as("doctorA", (q) => q(`select id from public.messages where thread_id = $1`, [T_MED]))).length).toBe(1);
    expect((await as("doctorA", (q) => q(`select id from public.messages where thread_id = $1`, [T_ADMIN]))).length).toBe(0);
  });
  it("another clinic sees nothing of this clinic, and vice versa", async () => {
    for (const u of ["deskB", "adminB", "doctorB"] as const) {
      const rows = await as(u, (q) => q<{ id: string }>(`select id from public.message_threads`));
      expect(rows.map((r) => r.id).filter((id) => id !== T_B), u).toEqual([]);
    }
  });
});

describe("a patient starting and continuing a conversation", () => {
  it("starts a thread: patient, clinic and status come from the database; waiting on staff", async () => {
    await as("patientA", async (q) => {
      const r = await start(q);
      expect(r.ok, r.error).toBe(true);
      const [row] = await q<{ patient_id: string; category: string; status: string; awaiting: string; urgent: boolean }>(`select patient_id, category, status, awaiting, urgent from public.message_threads order by created_at desc limit 1`);
      expect(row).toMatchObject({ patient_id: "a2000000-0000-4000-8000-000000000001", category: "admin", status: "open", awaiting: "staff", urgent: false });
    });
  });
  it("only patients can start; unknown lanes and empty text are refused", async () => {
    for (const u of ["deskA", "doctorA", "adminA", "labA"] as const) await as(u, async (q) => { expect((await start(q)).error, u).toMatch(/Only patients/); });
    await as("patientA", async (q) => {
      expect((await start(q, "billing")).ok).toBe(false);
      expect((await start(q, "admin", "  ", "text")).ok).toBe(false);
      expect((await start(q, "admin", "Subject", "   ")).ok).toBe(false);
      expect((await start(q, "admin", "x".repeat(121), "text")).ok).toBe(false);
      expect((await start(q, "admin", "Subject", "x".repeat(4001))).ok).toBe(false);
    });
  });
  it("cannot create threads or messages directly, or for another patient's thread", async () => {
    await as("patientA", async (q) => {
      expect((await attempt(q, `insert into public.message_threads (clinic_id, patient_id, category, subject) values ($1, 'a2000000-0000-4000-8000-000000000001', 'admin', 'x')`, [CLINIC_A])).ok).toBe(false);
    });
    await as("patientB", async (q) => {
      expect((await attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values ($1, $2, gen_random_uuid(), 'patient', 'hi')`, [CLINIC_A, T_ADMIN])).ok).toBe(false);
    });
  });
  it("a patient reply moves the thread back to 'waiting on staff'; a staff reply to 'waiting on patient'", async () => {
    await scenario(async (q) => {
      await act(q, "deskA");
      expect((await send(q, T_ADMIN, "Yes, 3pm works.")).ok).toBe(true);
      expect(await thread(q, T_ADMIN)).toMatchObject({ awaiting: "patient", waiting_since: null });
      await act(q, "patientA");
      expect((await attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values ($1, $2, gen_random_uuid(), 'admin', 'Great')`, [CLINIC_A, T_ADMIN])).ok).toBe(true);
      const t = await thread(q, T_ADMIN);
      expect(t.awaiting).toBe("staff"); expect(t.waiting_since).toBeInstanceOf(Date);
    });
  });
  it("sender and role cannot be forged", async () => {
    await as("patientA", async (q) => {
      await attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body, created_at) values ($1, $2, 'a0000000-0000-4000-8000-000000000002', 'doctor', 'forged', '2001-01-01')`, [CLINIC_A, T_ADMIN]);
      const [m] = await q<{ sender_id: string; sender_role: string; created_at: Date }>(`select sender_id, sender_role, created_at from public.messages where body = 'forged'`);
      expect(m).toMatchObject({ sender_id: "a0000000-0000-4000-8000-000000000007", sender_role: "patient" });
      expect(m!.created_at.getFullYear()).toBeGreaterThan(2020);
    });
  });
});

describe("staff answering", () => {
  it("only the lane's staff answer: doctors the medical lane, reception/admin the administrative lane", async () => {
    for (const [u, th, ok] of [["doctorA", T_MED, true], ["doctorA", T_ADMIN, false], ["deskA", T_ADMIN, true], ["adminA", T_ADMIN, true], ["deskA", T_MED, false], ["adminA", T_MED, false], ["labA", T_ADMIN, false], ["pharmA", T_MED, false], ["deskB", T_ADMIN, false]] as const)
      await as(u, async (q) => { expect((await send(q, th)).ok, `${u} ${th}`).toBe(ok); });
  });
  it("closed conversations take no messages; staff reopen, patients cannot reopen", async () => {
    await scenario(async (q) => {
      await act(q, "deskA");
      await q(`select public.set_message_thread_status($1, 'closed')`, [T_ADMIN]);
      expect(await thread(q, T_ADMIN)).toMatchObject({ status: "closed" });
      expect((await send(q, T_ADMIN)).error).toMatch(/closed/);
      await act(q, "patientA");
      expect((await attempt(q, `select public.set_message_thread_status($1, 'open')`, [T_ADMIN])).error).toMatch(/close your own/);
      await act(q, "deskA");
      await q(`select public.set_message_thread_status($1, 'open')`, [T_ADMIN]);
      expect((await send(q, T_ADMIN)).ok).toBe(true);
    });
  });
  it("a patient can close their own; a colleague outside the lane cannot", async () => {
    await scenario(async (q) => {
      await act(q, "doctorA");
      expect((await attempt(q, `select public.set_message_thread_status($1, 'closed')`, [T_ADMIN])).ok).toBe(false);
      await act(q, "patientA");
      expect((await attempt(q, `select public.set_message_thread_status($1, 'closed')`, [T_ADMIN])).ok).toBe(true);
    });
  });
  it("threads cannot be edited directly by anyone", async () => {
    for (const u of ["patientA", "deskA", "doctorA", "adminA"] as const)
      await as(u, async (q) => { expect((await attempt(q, `update public.message_threads set urgent = false, subject = 'x' where id = $1`, [T_ADMIN])).ok, u).toBe(false); });
  });
});

describe("urgent flag is set by the database", () => {
  it("an urgent-sounding message is flagged, still delivered (never blocked), and the flag sticks", async () => {
    await as("patientA", async (q) => {
      const r = await start(q, "medical", "Help", "I have chest pain right now");
      expect(r.ok, r.error).toBe(true);
      const id = (await q<{ id: string }>(`select id from public.message_threads order by created_at desc limit 1`))[0]!.id;
      expect((await thread(q, id)).urgent).toBe(true);
      await attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values ($1, $2, gen_random_uuid(), 'patient', 'Feeling better now')`, [CLINIC_A, id]);
      expect((await thread(q, id)).urgent).toBe(true);
    });
  });
  it("urgency can appear in a later message too, and a client cannot clear it", async () => {
    await as("patientA", async (q) => {
      await attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values ($1, $2, gen_random_uuid(), 'patient', 'I think I am having a heart attack')`, [CLINIC_A, T_MED]);
      expect((await thread(q, T_MED)).urgent).toBe(true);
      expect((await attempt(q, `update public.message_threads set urgent = false where id = $1`, [T_MED])).ok).toBe(false);
    });
  });
  it("a staff message containing urgent words does not flag the thread (only the patient's words do)", async () => {
    await as("doctorA", async (q) => {
      await attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values ($1, $2, gen_random_uuid(), 'doctor', 'If you get chest pain call 999')`, [CLINIC_A, T_MED]);
      expect((await thread(q, T_MED)).urgent).toBe(false);
    });
  });
  it("an ordinary message is not flagged", async () => {
    await as("patientA", async (q) => { await start(q, "admin", "Bill", "My bill looks wrong"); expect((await q<{ urgent: boolean }>(`select urgent from public.message_threads order by created_at desc limit 1`))[0]!.urgent).toBe(false); });
  });
});

describe("rate limits", () => {
  it("at most 5 new conversations in 24 hours", async () => {
    await as("patientA", async (q) => {
      for (let i = 0; i < 4; i++) expect((await start(q, "admin", `Q${i}`, "hello")).ok).toBe(true); // 1 seeded in the last 24 h + 4 = 5
      expect((await start(q, "admin", "One too many", "hello")).error).toMatch(/several conversations/);
    });
  });
  it("at most 20 messages per hour per conversation", async () => {
    await as("patientA", async (q) => {
      let blocked = "";
      for (let i = 0; i < 25 && !blocked; i++) {
        const r = await attempt(q, `insert into public.messages (clinic_id, thread_id, sender_id, sender_role, body) values ($1, $2, gen_random_uuid(), 'patient', $3)`, [CLINIC_A, T_ADMIN, `m${i}`]);
        if (!r.ok) blocked = r.error!;
      }
      expect(blocked).toMatch(/Too many messages/);
      expect((await q<{ n: number }>(`select count(*)::int as n from public.messages where thread_id = $1 and sender_role = 'patient' and body like 'm%'`, [T_ADMIN]))[0]!.n).toBe(20);
    });
  });
});

describe("the daily limit cannot be raced", () => {
  /** Two real connections: the second request must WAIT for the first, so its count includes the first's thread. */
  it("a second start_message_thread by the same patient waits for the first to finish", async () => {
    const claims = JSON.stringify({ sub: U.patientA, role: "authenticated", aud: "authenticated" });
    const open = async () => {
      const c = await pool.connect();
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [claims]);
      return c;
    };
    const c1 = await open();
    const c2 = await open();
    try {
      await c1.query("select public.start_message_thread('admin', 'First', 'hello')");
      let secondDone = false;
      const second = c2.query("select public.start_message_thread('admin', 'Second', 'hello')").then(() => { secondDone = true; });
      await new Promise((r) => setTimeout(r, 400));
      expect(secondDone, "the second call must be waiting on the first patient lock").toBe(false);
      await c1.query("rollback"); // nothing was committed, so the test leaves no data behind
      await second;
      expect(secondDone).toBe(true);
    } finally {
      await c1.query("rollback").catch(() => undefined);
      await c2.query("rollback").catch(() => undefined);
      c1.release();
      c2.release();
    }
  });
});

describe("immutability and audit", () => {
  it("messages cannot be edited or deleted, by anyone including the owner", async () => {
    for (const u of ["patientA", "deskA", "adminA", null] as const)
      await (u ? as(u, run) : scenario(run));
    async function run(q: Q) {
      expect((await attempt(q, `update public.messages set body = 'rewritten' returning id`)).rows).toBe(0);
      expect((await attempt(q, `delete from public.messages returning id`)).rows).toBe(0);
    }
    await scenario(async (q) => {
      expect((await attempt(q, `update public.messages set body = 'rewritten'`)).error).toMatch(/cannot be changed or deleted/);
      expect((await attempt(q, `delete from public.messages`)).error).toMatch(/cannot be changed or deleted/);
    });
  });
  it("audit records field names only, never message text", async () => {
    await scenario(async (q) => {
      await act(q, "patientA"); await start(q, "medical", "Private", "very private words here");
      await act(q, "adminA");
      const log = await q<Record<string, unknown>>(`select * from public.audit_log where table_name in ('messages', 'message_threads')`);
      expect(log.length).toBeGreaterThan(0);
      expect(JSON.stringify(log)).not.toMatch(/private words|Private/);
    });
  });
  it("opening a conversation can be access-logged by those who can read it, and only them", async () => {
    await as("doctorA", async (q) => { await q(`select public.log_record_access('message_threads', $1)`, [T_MED]); });
    await as("adminA", async (q) => { expect((await attempt(q, `select public.log_record_access('message_threads', $1)`, [T_MED])).error).toMatch(/Record not found/); });
  });
});
