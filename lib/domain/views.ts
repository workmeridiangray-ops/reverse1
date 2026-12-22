/** List pages that support saved views, and the filters each one understands. Nothing else is ever stored or put into a link. */
export const VIEW_PAGES: Record<string, string[]> = {
  "/app/sales": ["q", "status"], "/app/purchasing": ["q", "status"], "/app/production": ["q", "status"], "/app/items": ["q", "kind"], "/app/inventory": ["q"], "/app/audit": ["q"],
};
/** Canonical query string: known filters only, fixed order, blanks and the page number dropped, so equal filters compare equal. */
export function viewQuery(page: string, get: (k: string) => string | null | undefined): string {
  const p = new URLSearchParams(); for (const k of VIEW_PAGES[page] ?? []) { const v = (get(k) ?? "").trim().slice(0, 100); if (v) p.set(k, v); } return p.toString();
}
