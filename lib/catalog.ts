import { run } from "./db";
export interface PlanRow { code: string; name: string; description: string | null; version_id: string; month: number; year: number; students: number; users: number; campuses: number; storage_mb: number; features: string[] }
export async function currentPlans(): Promise<PlanRow[]> {
  return run({}, (tx) => tx.q<PlanRow>(`select distinct on (p.id) p.code, p.name, p.description, v.id as version_id, v.price_month_minor as month, v.price_year_minor as year, v.max_students as students, v.max_users as users, v.max_campuses as campuses, v.max_storage_mb as storage_mb, v.features
    from plans p join plan_versions v on v.plan_id=p.id and v.effective_from <= current_date where p.active order by p.id, v.effective_from desc, v.version desc`).then((r) => r.sort((a, b) => a.month - b.month)));
}
