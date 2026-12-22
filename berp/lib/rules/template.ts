/** Document template text: plain text with whitelisted {{placeholders}}. Pure; output is always treated as text (React escapes it). */
// PARITY: must equal app.template_placeholders() in supabase/migrations (checked by tests/db/11-parity-templates).
export const PLACEHOLDERS = ["company.name", "company.address", "company.gstin", "company.phone", "company.email", "company.bank", "doc.number", "doc.date", "doc.total", "party.name", "party.gstin"] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

export function validateTemplateText(text: string): string | null {
  if (/[<>]/.test(text)) return "templates are plain text: remove < and >";
  for (const m of text.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)) if (!(PLACEHOLDERS as readonly string[]).includes(m[1]!)) return `unknown placeholder {{${m[1]}}}`;
  if (/\{\{[^}]*$/.test(text)) return "unclosed {{ in template";
  return null;
}

/** Replaces known placeholders; anything else is left as written (it cannot occur in saved templates). Values are inserted verbatim as text. */
export function renderTemplate(text: string, vars: Partial<Record<Placeholder, string>>): string {
  return text.replace(/\{\{\s*([^}]*?)\s*\}\}/g, (whole, key: string) => ((PLACEHOLDERS as readonly string[]).includes(key) ? (vars[key as Placeholder] ?? "") : whole));
}
