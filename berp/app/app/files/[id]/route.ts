import { createClient } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";
/** Sends an attachment as a download. Row-level security decides who may read it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const { data } = await (await createClient()).rpc("read_attachment", { p_id: id });
  const a = (data as any[] | null)?.[0];
  if (!a) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(a.base64, "base64"), { headers: { "content-type": a.mime, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.name)}`, "content-security-policy": "default-src 'none'; sandbox" } });
}
