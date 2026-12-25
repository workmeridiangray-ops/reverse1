import { pageOf, withApiKey } from "@/lib/api-auth";
export const dynamic = "force-dynamic";
export const GET = (req: Request) => withApiKey(req, "students:read", async (tx, url) => { const { limit, offset } = pageOf(url); const data = await tx.q("select student_no, full_name, email, status, created_at from students order by student_no limit $1 offset $2", [limit, offset]); return { data, limit, offset }; });
