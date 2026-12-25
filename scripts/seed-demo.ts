/* DEMO DATA ONLY. Creates "Demo University" with one user per role and a small academic structure.
   Refuses to run in production. All demo accounts use the password printed below; never use them for real. */
import { asSystem, enterTenant, pool } from "../lib/db";
import { hashPassword } from "../lib/crypto";
import { createTenant } from "../lib/tenants";
import { env } from "../lib/env";
export const DEMO_PASSWORD = "Demo-Pass-123";
async function main() {
  if (env.isProd) { console.error("Refusing to seed demo data in production."); process.exit(1); }
  const slug = process.env.DEMO_SLUG ?? "demo-university"; const pw = await hashPassword(DEMO_PASSWORD);
  const out = await asSystem(async (tx) => {
    if (await tx.maybe("select 1 from tenants where slug=$1", [slug])) throw new Error(`Demo tenant "${slug}" already exists. Set DEMO_SLUG to create another.`);
    const mk = async (email: string, name: string) => (await tx.one<{ id: string }>("insert into users(email, full_name, password_hash, email_verified_at) values ($1,$2,$3, now()) returning id", [email, name, pw])).id;
    const owner = await mk(`owner@${slug}.test`, "Olivia Owner"); const t = await createTenant(tx, { name: "Demo University", ownerUserId: owner, planCode: "growth" });
    await tx.exec("update tenants set slug=$2, status='active', setup=setup||'{\"institution\":true}' where id=$1", [t.id, slug]);
    await tx.exec("update subscriptions set status='active', trial_ends_at=null, current_period_start=now(), current_period_end=now()+interval '30 days' where tenant_id=$1", [t.id]);
    const role = async (k: string) => (await tx.one<{ id: string }>("select id from roles where key=$1", [k])).id; const mem = async (uid: string, rk: string, extra: Record<string, unknown> = {}) => (await tx.one<{ id: string }>("insert into memberships(tenant_id, user_id, role_id, department_id, student_id) values ($1,$2,$3,$4,$5) returning id", [t.id, uid, await role(rk), extra.dept ?? null, extra.student ?? null])).id;
    const staff: Record<string, string> = {}; for (const [k, n] of [["registrar", "Rita Registrar"], ["admissions", "Adi Admissions"], ["faculty", "Farah Faculty"], ["exam_controller", "Esha Exams"], ["finance", "Fiona Finance"]] as const) { const u = await mk(`${k}@${slug}.test`, n); staff[k] = await mem(u, k); }
    const u2 = await mk(`controller2@${slug}.test`, "Chandra Controller"); await mem(u2, "exam_controller");
    const c = (await tx.one<{ id: string }>("insert into campuses(tenant_id, code, name, city) values ($1,'MAIN','Main Campus','Pune') returning id", [t.id])).id;
    const school = (await tx.one<{ id: string }>("insert into schools(tenant_id, code, name) values ($1,'SOE','School of Engineering') returning id", [t.id])).id;
    const dept = (await tx.one<{ id: string }>("insert into departments(tenant_id, school_id, campus_id, code, name) values ($1,$2,$3,'CSE','Computer Science') returning id", [t.id, school, c])).id;
    const scale = JSON.stringify([{ min: 90, grade: "O", points: 10 }, { min: 80, grade: "A+", points: 9 }, { min: 70, grade: "A", points: 8 }, { min: 60, grade: "B+", points: 7 }, { min: 50, grade: "B", points: 6 }, { min: 40, grade: "C", points: 5 }, { min: 0, grade: "F", points: 0 }]);
    const reg = (await tx.one<{ id: string }>("insert into regulations(tenant_id, code, version, title, effective_from, status, min_credits_per_term, max_credits_per_term, pass_total_pct, pass_external_pct, grade_scale) values ($1,'R2026',1,'UG Credit Regulation 2026','2026-01-01','active',3,9,40,35,$2) returning id", [t.id, scale])).id;
    const prog = (await tx.one<{ id: string }>("insert into programmes(tenant_id, department_id, campus_id, code, name, duration_terms, credits_required) values ($1,$2,$3,'BTECH-CSE','B.Tech Computer Science',8,160) returning id", [t.id, dept, c])).id;
    const batch = (await tx.one<{ id: string }>("insert into batches(tenant_id, programme_id, regulation_id, name, intake_year) values ($1,$2,$3,'B.Tech CSE 2026',2026) returning id", [t.id, prog, reg])).id;
    const term = (await tx.one<{ id: string }>("insert into terms(tenant_id, name, starts_on, ends_on, status, add_drop_closes) values ($1,'Autumn 2026',current_date - 30, current_date + 120,'running', current_date + 30) returning id", [t.id])).id;
    const course = async (code: string, title: string, cr: number) => (await tx.one<{ id: string }>("insert into courses(tenant_id, department_id, code, title, credits) values ($1,$2,$3,$4,$5) returning id", [t.id, dept, code, title, cr])).id;
    const c101 = await course("CS101", "Programming Fundamentals", 4); const c102 = await course("CS102", "Discrete Mathematics", 3); const c201 = await course("CS201", "Data Structures", 4);
    await tx.exec("insert into course_prerequisites(tenant_id, course_id, prerequisite_id) values ($1,$2,$3)", [t.id, c201, c101]);
    const room = (await tx.one<{ id: string }>("insert into rooms(tenant_id, campus_id, code, name, capacity) values ($1,$2,'A-101','Lecture Hall A-101',60) returning id", [t.id, c])).id;
    const section = async (cid: string, cap: number) => { const o = (await tx.one<{ id: string }>("insert into offerings(tenant_id, term_id, course_id) values ($1,$2,$3) returning id", [t.id, term, cid])).id; return (await tx.one<{ id: string }>("insert into sections(tenant_id, offering_id, code, capacity, faculty_membership_id) values ($1,$2,'A',$3,$4) returning id", [t.id, o, cap, staff.faculty])).id; };
    const s101 = await section(c101, 2); const s102 = await section(c102, 40); await section(c201, 40);
    await tx.exec("insert into timetable_slots(tenant_id, term_id, section_id, room_id, faculty_membership_id, weekday, starts, ends) values ($1,$2,$3,$4,$5,1,'09:00','10:00'), ($1,$2,$6,$4,$5,2,'09:00','10:00')", [t.id, term, s101, room, staff.faculty, s102]);
    const head = (await tx.one<{ id: string }>("insert into fee_heads(tenant_id, code, name, kind) values ($1,'TUITION','Tuition fee','tuition') returning id", [t.id])).id;
    const plan = (await tx.one<{ id: string }>("insert into fee_plans(tenant_id, programme_id, term_no, name) values ($1,$2,1,'Semester 1') returning id", [t.id, prog])).id; await tx.exec("insert into fee_plan_items(tenant_id, plan_id, head_id, amount_minor) values ($1,$2,$3,5000000)", [t.id, plan, head]);
    const cycle = (await tx.one<{ id: string }>("insert into admission_cycles(tenant_id, name, intake_year, opens_on, closes_on) values ($1,'2026 Undergraduate',2026,current_date - 60, current_date + 60) returning id", [t.id])).id; await tx.exec("insert into seat_matrix(tenant_id, cycle_id, programme_id, category, seats, deposit_minor) values ($1,$2,$3,'General',2,1000000)", [t.id, cycle, prog]);
    const students: string[] = []; for (let i = 1; i <= 4; i++) { const s = (await tx.one<{ id: string }>("insert into students(tenant_id, student_no, full_name, email, adviser_membership_id) values ($1,$2,$3,$4,null) returning id", [t.id, `2026000${i}`, ["Aarav Mehta", "Bhavna Rao", "Chirag Shah", "Divya Nair"][i - 1], `student${i}@${slug}.test`])).id; await tx.exec("insert into enrolments(tenant_id, student_id, programme_id, batch_id, starts_on) values ($1,$2,$3,$4,current_date - 30)", [t.id, s, prog, batch]); const u = await mk(`student${i}@${slug}.test`, ["Aarav Mehta", "Bhavna Rao", "Chirag Shah", "Divya Nair"][i - 1]!); await mem(u, "student", { student: s }); students.push(s); }
    await enterTenant(tx, t.id); for (const sid of students) await tx.exec("insert into fee_ledger(tenant_id, student_id, term_id, kind, amount_minor, head_id, due_on, note) values ($1,$2,$3,'demand',5000000,$4,current_date + 15,'Fee plan')", [t.id, sid, term, head]);
    return { slug, tenant: t.id };
  });
  console.log(`Demo workspace ready: ${out.slug}\nLogins (password ${DEMO_PASSWORD}): owner@, registrar@, admissions@, faculty@, exam_controller@, controller2@, finance@, student1@..student4@ + ${out.slug}.test`);
  await pool().end();
}
main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
