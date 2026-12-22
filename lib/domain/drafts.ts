/** Forms that keep a draft. Only "new record" forms: a draft of an edit form could later overwrite newer values. */
export const DRAFT_FORMS = ["sales-order", "quotation", "purchase-order", "purchase-request", "item", "support-ticket"] as const;
export type DraftForm = (typeof DRAFT_FORMS)[number];
export type DraftData = Record<string, string[]>;
/** What a form is given to work with: its key, and an earlier draft if there is one. */
export type Draft = { form: DraftForm; data: DraftData | null; savedAt: string | null };
export const DRAFT_MAX_BYTES = 20_000, DRAFT_DAYS = 30;
type El = { name: string; type: string; value: string; checked?: boolean; disabled?: boolean };
/** Hidden fields are ids and one-time keys that belong to the page, so they are not part of a draft; passwords and files never are. */
export const draftable = (e: Pick<El, "name" | "type">) => !!e.name && !e.name.startsWith("_") && !["hidden", "password", "file", "submit", "button", "reset"].includes(e.type);
const tick = (e: El) => e.type === "checkbox" || e.type === "radio";
export function readDraft(els: Iterable<El>): DraftData {
  const d: DraftData = {}; for (const e of els) { if (!draftable(e) || e.disabled) continue; const list = (d[e.name] ??= []); if (tick(e)) { if (e.checked) list.push(e.value); } else list.push(e.value); } return d;
}
/** Puts a draft back. Returns how many values no longer fit, for example a customer that has been deactivated. */
export function applyDraft(els: Iterable<El>, d: DraftData): number {
  const at: Record<string, number> = {}; let lost = 0;
  for (const e of els) { if (!draftable(e) || !Object.hasOwn(d, e.name)) continue; const vals = d[e.name]!; if (tick(e)) { e.checked = vals.includes(e.value); continue; } const i = (at[e.name] = (at[e.name] ?? -1) + 1); const v = vals[i]; if (v === undefined) continue; e.value = v; if (e.value !== v) { lost++; e.value = ""; } }
  return lost;
}
export function validDraft(form: unknown, data: unknown): data is DraftData {
  return DRAFT_FORMS.includes(form as DraftForm) && !!data && typeof data === "object" && !Array.isArray(data) && Object.entries(data).every(([k, v]) => k.length <= 60 && draftable({ name: k, type: "text" }) && Array.isArray(v) && v.every((x) => typeof x === "string")) && JSON.stringify(data).length <= DRAFT_MAX_BYTES;
}
