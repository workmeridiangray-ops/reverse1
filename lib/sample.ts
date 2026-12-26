import type { Tx } from "./db";
/** Sample academic structure for trying a NON-PRODUCTION workspace. Every row is coded SMP-* so it is recognisable and removable; no people, grades or money are created. */
export async function loadSample(tx: Tx, tenantId: string) {
  const one = async (sql: string, p: unknown[]) => (await tx.one<{ id: string }>(sql, p)).id;
  const c = await one("insert into campuses(tenant_id, code, name, city) values ($1,'SMP-MAIN','Sample Campus','Sample City') returning id", [tenantId]);
  const school = await one("insert into schools(tenant_id, code, name) values ($1,'SMP-SCH','Sample School') returning id", [tenantId]);
  const dept = await one("insert into departments(tenant_id, school_id, campus_id, code, name) values ($1,$2,$3,'SMP-DEPT','Sample Department') returning id", [tenantId, school, c]);
  const scale = JSON.stringify([{ min: 90, grade: "O", points: 10 }, { min: 80, grade: "A+", points: 9 }, { min: 70, grade: "A", points: 8 }, { min: 60, grade: "B+", points: 7 }, { min: 50, grade: "B", points: 6 }, { min: 40, grade: "C", points: 5 }, { min: 0, grade: "F", points: 0 }]);
  const reg = await one("insert into regulations(tenant_id, code, version, title, effective_from, status, min_credits_per_term, max_credits_per_term, pass_total_pct, pass_external_pct, grade_scale) values ($1,'SMP-REG',1,'Sample regulation','2026-01-01','active',3,9,40,35,$2) returning id", [tenantId, scale]);
  const prog = await one("insert into programmes(tenant_id, department_id, campus_id, code, name, duration_terms, credits_required) values ($1,$2,$3,'SMP-PRG','Sample Programme',6,120) returning id", [tenantId, dept, c]);
  await tx.exec("insert into batches(tenant_id, programme_id, regulation_id, name, intake_year) values ($1,$2,$3,'SMP-Batch 2026',2026)", [tenantId, prog, reg]);
  await tx.exec("insert into terms(tenant_id, name, starts_on, ends_on, status, add_drop_closes) values ($1,'SMP-Term',current_date, current_date + 120,'planned', current_date + 30)", [tenantId]);
  for (const [code, title, cr] of [["SMP-101", "Sample Course One", 3], ["SMP-102", "Sample Course Two", 4]] as const) await tx.exec("insert into courses(tenant_id, department_id, code, title, credits) values ($1,$2,$3,$4,$5)", [tenantId, dept, code, title, cr]);
  await tx.exec("insert into rooms(tenant_id, campus_id, code, name, capacity) values ($1,$2,'SMP-R1','Sample Room',40)", [tenantId, c]);
  await tx.exec("update tenants set setup = setup || '{\"sample\":true}' where id=$1", [tenantId]);
}
/** Deletes only SMP-* rows, children first. If anything real references them the database refuses (FK) and the caller reports it; nothing is half-removed because the caller's transaction rolls back. */
export async function removeSample(tx: Tx, tenantId: string) {
  const q = (sql: string) => tx.exec(sql, [tenantId]);
  await q("delete from terms where tenant_id=$1 and name like 'SMP-%'"); await q("delete from batches where tenant_id=$1 and name like 'SMP-%'"); await q("delete from rooms where tenant_id=$1 and code like 'SMP-%'");
  await q("delete from courses where tenant_id=$1 and code like 'SMP-%'"); await q("delete from programmes where tenant_id=$1 and code like 'SMP-%'"); await q("delete from regulations where tenant_id=$1 and code like 'SMP-%'");
  await q("delete from departments where tenant_id=$1 and code like 'SMP-%'"); await q("delete from schools where tenant_id=$1 and code like 'SMP-%'"); await q("delete from campuses where tenant_id=$1 and code like 'SMP-%'");
  await tx.exec("update tenants set setup = setup - 'sample' where id=$1", [tenantId]);
}
