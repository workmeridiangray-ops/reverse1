import { pageOf, withApiKey } from "@/lib/api-auth";
export const dynamic = "force-dynamic";
export const GET = (req: Request) => withApiKey(req, "courses:read", async (tx, url) => { const { limit, offset } = pageOf(url); const data = await tx.q("select c.code, c.title, c.credits, c.kind, d.code as department_code from courses c join departments d on d.id=c.department_id where c.active order by c.code limit $1 offset $2", [limit, offset]); return { data, limit, offset }; });
