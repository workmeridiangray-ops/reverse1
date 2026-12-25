/** Invitations: admin-only, hashed single-use expiring tokens, service-role-only acceptance. */
import { afterAll, describe, expect, it } from "vitest";
import { act, as, asOwner, asService, attempt, CLINIC_A, ID, makeAuthUser, pool, scenario, U, type Q } from "./helpers";

afterAll(() => pool.end());

const HASH = "a".repeat(64);
const invite = (q: Q, over: Partial<{ email: string; role: string; patient: string | null; hash: string; clinic: string }> = {}) =>
  attempt(q, `insert into public.invitations (clinic_id, email, full_name, role, patient_id, token_hash, created_by)
    values ($1, $2, 'Nia Test', $3, $4, $5, $6) returning id`,
    [over.clinic ?? CLINIC_A, over.email ?? "Nia@Example.TEST", over.role ?? "receptionist", over.patient ?? null, over.hash ?? HASH, U.adminA]);

describe("creating", () => {
  it("an administrator invites; the database lowercases the email and sets status, expiry and author", async () => {
    await as("adminA", async (q) => {
      const r = await attempt(q, `insert into public.invitations (clinic_id, email, full_name, role, token_hash, created_by, status, expires_at, accepted_at)
        values ($1, 'Nia@Example.TEST', 'Nia Test', 'receptionist', $2, $3, 'accepted', now() + interval '10 years', now()) returning id`, [CLINIC_A, HASH, U.doctorA]);
      expect(r.ok, r.error).toBe(true);
      const [row] = await q<{ email: string; status: string; days: number; created_by: string; accepted_at: Date | null }>(
        `select email, status, extract(day from expires_at - created_at)::int as days, created_by, accepted_at from public.invitations`);
      expect(row).toMatchObject({ email: "nia@example.test", status: "pending", days: 7, created_by: U.adminA, accepted_at: null });
    });
  });
  it.each(["doctorA", "deskA", "labA", "pharmA", "patientA", "inactiveDeskA"] as const)("%s cannot invite", async (u) => {
    await as(u, async (q) => { expect((await invite(q)).ok, u).toBe(false); });
  });
  it("cannot invite into another clinic", async () => {
    await as("adminA", async (q) => { expect((await invite(q, { clinic: "bbbbbbbb-0000-4000-8000-000000000000" })).ok).toBe(false); });
  });
  it("a patient role needs a patient record of THIS clinic; staff roles must not have one", async () => {
    await as("adminA", async (q) => {
      expect((await invite(q, { role: "patient" })).ok).toBe(false);
      expect((await invite(q, { role: "receptionist", patient: ID.george })).ok).toBe(false);
      expect((await invite(q, { role: "patient", patient: "b2000000-0000-4000-8000-000000000001" })).ok).toBe(false);
      expect((await invite(q, { role: "patient", patient: ID.george })).ok).toBe(true);
    });
  });
  it("a patient who already has a portal account cannot be invited again", async () => {
    await as("adminA", async (q) => { expect((await invite(q, { role: "patient", patient: ID.amal })).error).toMatch(/already has a portal account/); });
  });
  it("only a 64-hex hash is accepted as the token (a raw secret cannot be stored by mistake)", async () => {
    await as("adminA", async (q) => { expect((await invite(q, { hash: "plain-text-secret" })).ok).toBe(false); });
  });
  it("tokens are unique", async () => {
    await as("adminA", async (q) => { await invite(q); expect((await invite(q, { email: "other@example.test" })).ok).toBe(false); });
  });
});

describe("revoking and reading", () => {
  it("an administrator revokes a pending invitation and nothing else about it", async () => {
    await as("adminA", async (q) => {
      await invite(q);
      expect((await attempt(q, `update public.invitations set role = 'admin'`)).error).toMatch(/can only be revoked/);
      expect((await attempt(q, `update public.invitations set status = 'revoked', email = 'x@y.zz'`)).error).toMatch(/cannot be edited/);
      expect((await attempt(q, `update public.invitations set status = 'revoked'`)).ok).toBe(true);
      expect((await attempt(q, `update public.invitations set status = 'revoked'`)).error).toMatch(/can only be revoked while it is pending/);
    });
  });
  it("only administrators of the same clinic can read invitations", async () => {
    await scenario(async (q) => {
      await act(q, "adminA"); await invite(q);
      await act(q, "adminA"); expect((await q(`select id from public.invitations`)).length).toBe(1);
      for (const u of ["doctorA", "deskA", "labA", "pharmA", "patientA", "adminB", "deskB"] as const) { await act(q, u); expect(await q(`select id from public.invitations`), u).toHaveLength(0); }
    });
  });
  it("the token hash is stored but never the secret; audit has field names only", async () => {
    await scenario(async (q) => {
      await act(q, "adminA"); await invite(q);
      const log = await q<Record<string, unknown>>(`select * from public.audit_log where table_name = 'invitations'`);
      expect(log.length).toBeGreaterThan(0);
      expect(JSON.stringify(log)).not.toMatch(/nia@example|a{64}/i);
    });
  });
});

describe("accepting (service role only)", () => {
  const setup = async (q: Q, over = {}) => { await act(q, "adminA"); await invite(q, over); await act(q, null); };
  it("creates the profile with the invited role and clinic, and marks it accepted", async () => {
    await scenario(async (q) => {
      await setup(q);
      const user = await makeAuthUser(q, "nia@example.test");
      await q(`set local role service_role`);
      expect((await q<{ state: string }>(`select state from public.lookup_invitation($1)`, [HASH]))[0]!.state).toBe("pending");
      await q(`select public.accept_invitation($1, $2)`, [HASH, user]);
      expect((await q<{ state: string }>(`select state from public.lookup_invitation($1)`, [HASH]))[0]!.state).toBe("accepted");
      await q(`reset role`);
      expect((await q(`select role, clinic_id, full_name from public.profiles where id = $1`, [user]))[0]).toEqual({ role: "receptionist", clinic_id: CLINIC_A, full_name: "Nia Test" });
    });
  });
  it("a patient invitation links the account to the patient record", async () => {
    await scenario(async (q) => {
      await setup(q, { role: "patient", patient: ID.george });
      const user = await makeAuthUser(q, "george@example.test");
      await q(`set local role service_role`);
      await q(`select public.accept_invitation($1, $2)`, [HASH, user]);
      await q(`reset role`);
      expect((await q<{ auth_user_id: string }>(`select auth_user_id from public.patients where id = $1`, [ID.george]))[0]!.auth_user_id).toBe(user);
    });
  });
  it("single use: a second acceptance fails", async () => {
    await scenario(async (q) => {
      await setup(q);
      const u1 = await makeAuthUser(q, "one@example.test"); const u2 = await makeAuthUser(q, "two@example.test");
      await q(`set local role service_role`);
      await q(`select public.accept_invitation($1, $2)`, [HASH, u1]);
      expect((await attempt(q, `select public.accept_invitation($1, $2)`, [HASH, u2])).error).toMatch(/already been used or withdrawn/);
    });
  });
  it("expired and revoked invitations cannot be accepted", async () => {
    await scenario(async (q) => {
      await setup(q);
      const user = await makeAuthUser(q, "late@example.test");
      await q(`update public.invitations set expires_at = now() - interval '1 second'`);
      await q(`set local role service_role`);
      expect((await q<{ state: string }>(`select state from public.lookup_invitation($1)`, [HASH]))[0]!.state).toBe("expired");
      expect((await attempt(q, `select public.accept_invitation($1, $2)`, [HASH, user])).error).toMatch(/expired/);
    });
    await scenario(async (q) => {
      await setup(q);
      await act(q, "adminA"); await q(`update public.invitations set status = 'revoked'`); await act(q, null);
      const user = await makeAuthUser(q, "revoked@example.test");
      await q(`set local role service_role`);
      expect((await attempt(q, `select public.accept_invitation($1, $2)`, [HASH, user])).error).toMatch(/already been used or withdrawn/);
    });
  });
  it("an unknown token is refused", async () => {
    await asService(async (q) => {
      expect(await q(`select * from public.lookup_invitation($1)`, ["f".repeat(64)])).toHaveLength(0);
      expect((await attempt(q, `select public.accept_invitation($1, gen_random_uuid())`, ["f".repeat(64)])).error).toMatch(/not valid/);
    });
  });
  it.each(["adminA", "doctorA", "deskA", "patientA", null] as const)("%s cannot call lookup or accept directly", async (u) => {
    await as(u, async (q) => {
      expect((await attempt(q, `select * from public.lookup_invitation($1)`, [HASH])).error, String(u)).toMatch(/permission denied/);
      expect((await attempt(q, `select public.accept_invitation($1, gen_random_uuid())`, [HASH])).error, String(u)).toMatch(/permission denied/);
    });
  });
});

describe("rate limiter for the public invitation page", () => {
  const allow = (q: Q, bucket: string, limit = 3, secs = 60) => q<{ ok: boolean }>(`select public.allow_invite_attempt($1, $2, $3) as ok`, [bucket, limit, secs]).then((r) => r[0]!.ok);
  it("allows up to the limit in the window, then refuses without recording the refusal", async () => {
    await asService(async (q) => {
      expect([await allow(q, "client:aaaaaaaa"), await allow(q, "client:aaaaaaaa"), await allow(q, "client:aaaaaaaa")]).toEqual([true, true, true]);
      expect(await allow(q, "client:aaaaaaaa")).toBe(false);
      expect(await allow(q, "client:aaaaaaaa")).toBe(false);
      expect((await q<{ n: number }>(`select count(*)::int as n from public.invite_attempts where bucket = 'client:aaaaaaaa'`))[0]!.n).toBe(3);
    });
  });
  it("buckets are independent", async () => {
    await asService(async (q) => {
      for (let i = 0; i < 3; i++) await allow(q, "client:bbbbbbbb");
      expect(await allow(q, "client:bbbbbbbb")).toBe(false);
      expect(await allow(q, "client:cccccccc")).toBe(true);
    });
  });
  it("attempts outside the window stop counting, and day-old rows are cleaned away", async () => {
    await asOwner(async (q) => {
      await q(`insert into public.invite_attempts (bucket, at) values ('client:dddddddd', now() - interval '5 minutes'), ('client:dddddddd', now() - interval '5 minutes'), ('client:dddddddd', now() - interval '5 minutes'), ('client:eeeeeeee', now() - interval '2 days')`);
      expect(await allow(q, "client:dddddddd", 3, 60)).toBe(true); // the three old ones are outside a 60 s window
      expect((await q<{ n: number }>(`select count(*)::int as n from public.invite_attempts where bucket = 'client:eeeeeeee'`))[0]!.n).toBe(0);
    });
  });
  it("rejects nonsense limits", async () => {
    await asService(async (q) => {
      expect((await attempt(q, `select public.allow_invite_attempt('client:ffffffff', 0, 60)`)).error).toMatch(/positive/);
      expect((await attempt(q, `select public.allow_invite_attempt('short', 3, 60)`)).ok).toBe(false); // bucket length check
    });
  });
  it("only the service role can use it; nobody else can even read the table", async () => {
    for (const u of [null, "adminA", "patientA"] as const) {
      const run = async (q: Q) => {
        const call = await attempt(q, `select public.allow_invite_attempt('client:gggggggg', 3, 60)`);
        expect(call.ok, String(u)).toBe(false);
        expect(call.error, String(u)).toMatch(/permission denied/);
        const read = await attempt(q, `select * from public.invite_attempts`);
        expect(read.ok, String(u)).toBe(false);
      };
      await as(u, run);
    }
  });
  it("stores no personal data: only a bucket label and a time", async () => {
    const cols = await asOwner((q) => q<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'invite_attempts' order by 1`));
    expect(cols.map((c) => c.column_name)).toEqual(["at", "bucket", "id"]);
  });
});
