import "server-only";
import type { Db } from "../db";
import { UserError } from "../db";
import type { Ctx } from "./ctx";
import { VIEW_PAGES, viewQuery } from "@/lib/domain/views";

const MAX = 20;
export type View = { id: string; name: string; query: string };
export const listViews = async (c: Db, page: string): Promise<View[]> => (await c.query("select id, name, query from saved_views where page=$1 order by lower(name)", [page])).rows;
/** Saving under a name you already use replaces that view. */
export async function saveView(c: Db, x: Ctx, page: string, name: string, get: (k: string) => string | null | undefined) {
  if (!VIEW_PAGES[page]) throw new UserError("This list does not support saved views.");
  const n = name.trim(); if (!n || n.length > 40) throw new UserError("Give the view a name of up to 40 characters.");
  const query = viewQuery(page, get); if (!query) throw new UserError("Apply a search or filter first, then save it.");
  await c.query("select pg_advisory_xact_lock(hashtext($1))", [`views:${x.userId}:${page}`]);
  const others = (await c.query("select count(*)::int n from saved_views where page=$1 and lower(name)<>lower($2)", [page, n])).rows[0].n; if (others >= MAX) throw new UserError(`You can keep ${MAX} views per list. Delete one first.`);
  await c.query("insert into saved_views(company_id,user_id,page,name,query) values ($1,$2,$3,$4,$5) on conflict (company_id,user_id,page,lower(name)) do update set name=excluded.name, query=excluded.query", [x.companyId, x.userId, page, n, query]);
}
export async function deleteView(c: Db, id: string) { if (!(await c.query("delete from saved_views where id=$1", [id])).rowCount) throw new UserError("That view was already deleted.", "conflict"); }
