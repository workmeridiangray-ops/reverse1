import type { TenantAuth } from "./auth/session"; import type { Tx } from "./db";
export interface Notice { id: string; title: string; body: string; audience: string; section: string | null; by: string | null; mine: boolean; published_at: Date; expires_on: string | null }
export interface CalendarEvent { id: string; title: string; kind: string; starts_on: string; ends_on: string; audience: string }
/** Who may speak for the whole institution. */
export const mayPost = (a: TenantAuth) => ["workspace.manage", "academics.write", "exams.manage"].some((p) => (a.membership.permissions as string[]).includes(p));
const COLS = "select n.id, n.title, n.body, n.audience, c.code || ' §' || s.code as section, u.full_name as by, n.created_by=$1 as mine, n.published_at, n.expires_on from notices n left join sections s on s.id=n.section_id left join offerings o on o.id=s.offering_id left join courses c on c.id=o.course_id left join users u on u.id=n.created_by";
const LIVE = "(n.expires_on is null or n.expires_on >= current_date)";
/** What a student (or their guardian) sees: institution notices for students, and notices of the sections they are registered in. */
export const studentNotices = (tx: Tx, userId: string, studentId: string, limit = 30) => tx.q<Notice>(`${COLS} where ${LIVE} and (n.audience in ('all','students') or (n.audience='section' and exists (select 1 from registrations r where r.section_id=n.section_id and r.student_id=$2 and r.status='enrolled'))) order by n.published_at desc limit ${limit}`, [userId, studentId]);
/** What a staff member sees: everything for staff, what they posted, and notices of sections they teach. Offices that can post also see notices addressed to students. */
export const staffNotices = (tx: Tx, a: TenantAuth) => tx.q<Notice>(`${COLS} where (${LIVE} or n.created_by=$1) and (n.audience in ('all','staff') or n.created_by=$1 or $3 or s.faculty_membership_id=$2) order by n.published_at desc limit 50`, [a.user.id, a.membership.id, mayPost(a)]);
/** The next year of the academic calendar. Registration and teaching dates of each term are shown with it, so they are typed only once. */
export async function calendar(tx: Tx, who: "students" | "staff" | "all"): Promise<CalendarEvent[]> {
  const own = await tx.q<CalendarEvent>(`select id, title, kind, starts_on, ends_on, audience from calendar_events where ends_on >= current_date and starts_on < current_date + 370 and ($1='all' or audience in ('all',$1)) order by starts_on, title limit 200`, [who]);
  const terms = await tx.q<{ name: string; starts_on: string; ends_on: string; registration_opens: string | null; registration_closes: string | null }>("select name, starts_on, ends_on, registration_opens, registration_closes from terms where ends_on >= current_date order by starts_on limit 4");
  const t = terms.flatMap((x) => [{ id: "", title: `${x.name}: term dates`, kind: "teaching", starts_on: x.starts_on, ends_on: x.ends_on, audience: "all" }, ...(x.registration_opens && x.registration_closes ? [{ id: "", title: `${x.name}: course registration`, kind: "registration", starts_on: x.registration_opens, ends_on: x.registration_closes, audience: "all" }] : [])]);
  return [...own, ...t].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
}
