import { pageOf, withApiKey } from "@/lib/api-auth";
export const dynamic = "force-dynamic";
/** Published results only; absent/withheld/incomplete are returned as outcomes, never as zero marks. */
export const GET = (req: Request) => withApiKey(req, "results:read", async (tx, url) => { const { limit, offset } = pageOf(url); const data = await tx.q("select s.student_no, c.code as course_code, t.name as term, r.credits, r.total_pct::float, r.grade, r.grade_points::float, r.outcome, r.published_at from results r join students s on s.id=r.student_id join courses c on c.id=r.course_id join terms t on t.id=r.term_id where r.state='published' order by r.published_at desc, s.student_no limit $1 offset $2", [limit, offset]); return { data, limit, offset }; });
