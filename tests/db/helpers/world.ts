/** A small, throw-away institution for rule tests. Every call creates a new tenant, so files and tests never share data. */
import { randomUUID } from "node:crypto";
import { asSystem, enterTenant, pool, type Tx } from "@/lib/db";
import { createTenant } from "@/lib/tenants";
import { today } from "@/lib/rules/time";
import type { Auth, TenantAuth } from "@/lib/auth/session";

export const day = (offset: number) => today(offset);
const SCALE = JSON.stringify([{ min: 90, grade: "O", points: 10 }, { min: 60, grade: "B", points: 7 }, { min: 40, grade: "C", points: 5 }, { min: 0, grade: "F", points: 0 }]);

const made: string[] = [];
/** Call in afterAll: drops the emails and webhooks these tests queued, so they never crowd the real job runner, then closes the pool. */
export async function closeWorlds() { await asSystem((tx) => tx.exec("delete from jobs where tenant_id = any($1)", [made])); await pool().end(); }

export async function makeUser(name: string, o: { verified?: boolean; totp?: boolean; platformRole?: string } = {}) {
  const email = `${randomUUID()}@rules.test`;
  const id = (await asSystem((tx) => tx.one<{ id: string }>("insert into users(email, full_name, password_hash, email_verified_at, totp_enabled, platform_role) values ($1,$2,'x',$3,$4,$5) returning id",
    [email, name, o.verified === false ? null : new Date(), !!o.totp, o.platformRole ?? null]))).id;
  const auth: Auth = { sessionId: randomUUID(), user: { id, email, fullName: name, platformRole: o.platformRole ?? null, totpEnabled: !!o.totp }, workspace: null, membership: null };
  return { id, email, auth };
}

export async function makeWorld(o: { creditsRequired?: number; attendanceMin?: number } = {}) {
  const owner = await makeUser("Owner");
  const tag = randomUUID().slice(0, 8);
  const tenant = await asSystem((tx) => createTenant(tx, { name: `Rules ${tag}`, ownerUserId: owner.id, planCode: "growth" }));
  made.push(tenant.id);
  /** Run SQL inside this tenant. */
  const db = <T>(fn: (tx: Tx) => Promise<T>) => asSystem(async (tx) => { await enterTenant(tx, tenant.id); return fn(tx); });
  const one = <R extends object>(sql: string, p: unknown[] = []) => db((tx) => tx.one<R>(sql, p));
  const exec = (sql: string, p: unknown[] = []) => db((tx) => tx.exec(sql, p));
  const insert = async (table: string, row: Record<string, unknown>) => {
    const all = { tenant_id: tenant.id, ...row }; const k = Object.keys(all);
    return (await one<{ id: string }>(`insert into ${table}(${k.join(",")}) values (${k.map((_, i) => `$${i + 1}`).join(",")}) returning id`, Object.values(all))).id;
  };

  async function signedIn(user: { id: string; email: string; auth: Auth }, roleKey: string, studentId: string | null = null): Promise<TenantAuth> {
    const role = await one<{ id: string; name: string; permissions: string[] }>("select id, name, permissions from roles where key=$1", [roleKey]);
    const existing = await db((tx) => tx.maybe<{ id: string }>("select id from memberships where user_id=$1 and tenant_id=$2", [user.id, tenant.id]));
    const id = existing?.id ?? (await insert("memberships", { user_id: user.id, role_id: role.id, student_id: studentId }));
    return { ...user.auth, workspace: { id: tenant.id, name: `Rules ${tag}`, slug: tenant.slug, status: "trial", mode: "ok", setup: {}, subscription: null },
      membership: { id, roleKey, roleName: role.name, permissions: role.permissions, departmentId: null, campusIds: [], studentId, guardianOf: null } };
  }
  const staff = async (roleKey: string) => signedIn(await makeUser(roleKey), roleKey);

  const campus = await insert("campuses", { code: "MAIN", name: "Main", city: "Pune" });
  const school = await insert("schools", { code: "SOE", name: "Engineering" });
  const dept = await insert("departments", { school_id: school, campus_id: campus, code: "CSE", name: "Computing" });
  const reg = await insert("regulations", { code: "R26", version: 1, title: "Regulation", effective_from: "2026-01-01", status: "active", min_credits_per_term: 3, max_credits_per_term: 30, pass_total_pct: 40, pass_external_pct: 35, grade_scale: SCALE, attendance_min_pct: o.attendanceMin ?? 75 });
  const programme = await insert("programmes", { department_id: dept, campus_id: campus, code: "BTECH", name: "B.Tech", duration_terms: 8, credits_required: o.creditsRequired ?? 4 });
  const batch = await insert("batches", { programme_id: programme, regulation_id: reg, name: "B2026", intake_year: 2026 });
  const term = await insert("terms", { name: "Autumn", starts_on: day(-30), ends_on: day(120), status: "running", add_drop_closes: day(30) });
  const ownerAuth = await signedIn(owner, "owner");

  let n = 0;
  const w = {
    tenantId: tenant.id, db, one, exec, insert, staff, signedIn, owner: ownerAuth, campus, dept, reg, programme, batch, term,
    room: (capacity = 60) => insert("rooms", { campus_id: campus, code: `R${++n}`, name: "Hall", capacity }),
    async student(status = "active") {
      const no = `S${String(++n).padStart(4, "0")}`; const name = `Student ${no}`;
      const id = await insert("students", { student_no: no, full_name: name, status });
      const enrolment = await insert("enrolments", { student_id: id, programme_id: programme, batch_id: batch, starts_on: day(-30) });
      return { id, no, name, enrolment };
    },
    /** A portal login for an existing student. */
    async login(student: { id: string; name: string }) { return signedIn(await makeUser(student.name), "student", student.id); },
    async section(faculty: TenantAuth | null = null, credits = 4) {
      const code = `C${++n}`; const course = await insert("courses", { department_id: dept, code, title: code, credits });
      const offering = await insert("offerings", { term_id: term, course_id: course });
      const id = await insert("sections", { offering_id: offering, code: "A", capacity: 60, faculty_membership_id: faculty?.membership.id ?? null });
      return { id, course, code, credits };
    },
    async register(student: { id: string }, section: { id: string; course: string; credits: number }, status = "enrolled") {
      const id = await insert("registrations", { student_id: student.id, section_id: section.id, term_id: term, course_id: section.course, status, credits: section.credits });
      if (status === "enrolled") await exec("update sections set enrolled = enrolled + 1 where id=$1", [section.id]);
      return id;
    },
    /** A published result in a course of its own (or in `section`). */
    async result(student: { id: string }, r: { outcome?: string; points?: number; credits?: number } = {}) {
      const s = await w.section(null, r.credits ?? 4); const registration = await w.register(student, s); const outcome = r.outcome ?? "pass";
      await insert("results", { student_id: student.id, section_id: s.id, registration_id: registration, term_id: term, course_id: s.course, regulation_id: reg, credits: s.credits,
        grade: outcome === "pass" ? "B" : null, grade_points: outcome === "pass" ? (r.points ?? 7) : outcome === "fail" ? 0 : null, outcome, state: "published", published_at: new Date() });
      return s;
    },
    /** `present` attended out of `held` classes. */
    async attendance(student: { id: string }, section: { id: string }, present: number, held: number) {
      for (let i = 0; i < held; i++) {
        const cs = await insert("class_sessions", { section_id: section.id, held_on: day(-20 + i) });
        await exec("insert into attendance(tenant_id, session_id, student_id, status) values ($1,$2,$3,$4)", [tenant.id, cs, student.id, i < present ? "present" : "absent"]);
      }
    },
    owes: (student: { id: string }, minor: number) => exec("insert into fee_ledger(tenant_id, student_id, kind, amount_minor, note) values ($1,$2,'demand',$3,'test')", [tenant.id, student.id, minor]),
    pays: (student: { id: string }, minor: number) => exec("insert into fee_ledger(tenant_id, student_id, kind, amount_minor, note) values ($1,$2,'concession',$3,'test')", [tenant.id, student.id, minor]),
    audited: async (action: string, entityId: string) => (await one<{ n: number }>("select count(*)::int n from audit_log where action=$1 and entity_id=$2", [action, entityId])).n,
  };
  return w;
}
export type World = Awaited<ReturnType<typeof makeWorld>>;
