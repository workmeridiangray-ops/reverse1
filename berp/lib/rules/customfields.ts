/** Turns submitted form values into the JSON stored in `custom`, mirroring the database's type rules. Pure. */
export type FieldDef = { id: string; key: string; label: string; type: "text" | "number" | "date" | "select" | "checkbox"; options: string[] | null; required: boolean; active: boolean };

export function parseCustomValues(defs: FieldDef[], get: (name: string) => string | null | undefined, opts: { enforceRequired?: boolean } = {}): { custom: Record<string, string | number | boolean>; errors: string[] } {
  const custom: Record<string, string | number | boolean> = {}, errors: string[] = [];
  const need = opts.enforceRequired !== false; // drafts (sales orders) may be saved incomplete; the database checks again at confirmation
  for (const d of defs.filter((x) => x.active)) {
    const raw = (get(`cf_${d.key}`) ?? "").trim();
    if (d.type === "checkbox") { if (raw === "on" || raw === "true") custom[d.key] = true; else if (d.required && need) errors.push(`${d.label} is required`); continue; }
    if (raw === "") { if (d.required && need) errors.push(`${d.label} is required`); continue; }
    if (d.type === "text") { if (raw.length > 200) errors.push(`${d.label} must be up to 200 characters`); else custom[d.key] = raw; }
    else if (d.type === "number") { if (!/^-?\d+(\.\d+)?$/.test(raw)) errors.push(`${d.label} must be a number`); else custom[d.key] = Number(raw); }
    else if (d.type === "date") { if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || new Date(raw).toISOString().slice(0, 10) !== raw) errors.push(`${d.label} must be a real date`); else custom[d.key] = raw; }
    else if (d.type === "select") { if (!(d.options ?? []).includes(raw)) errors.push(`${d.label} must be one of: ${(d.options ?? []).join(", ")}`); else custom[d.key] = raw; }
  }
  return { custom, errors };
}

export function displayValue(d: Pick<FieldDef, "type">, v: unknown): string {
  if (v === undefined || v === null || v === "") return "—";
  if (d.type === "checkbox") return v ? "Yes" : "No";
  return String(v);
}
