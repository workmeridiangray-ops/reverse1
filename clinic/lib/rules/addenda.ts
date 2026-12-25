/**
 * Addenda: corrections and additions to a SIGNED consultation note. Pure.
 *
 * A signed note is never edited. A doctor who spots a mistake or learns
 * something later adds an addendum: a new, dated, immutable entry that sits
 * beside the original. The database stamps the author and time.
 */
export const ADDENDUM_KINDS = ["correction", "additional"] as const;
export type AddendumKind = (typeof ADDENDUM_KINDS)[number];
export const ADDENDUM_SECTIONS = ["subjective", "objective", "assessment", "plan"] as const;
export type AddendumSection = (typeof ADDENDUM_SECTIONS)[number];

export const MAX_ADDENDUM_LENGTH = 4000;
export const MIN_ADDENDUM_LENGTH = 5;

export const KIND_LABEL: Readonly<Record<AddendumKind, string>> = { correction: "Correction", additional: "Additional information" };

export function isKind(v: unknown): v is AddendumKind {
  return typeof v === "string" && (ADDENDUM_KINDS as readonly string[]).includes(v);
}
export function isSection(v: unknown): v is AddendumSection {
  return typeof v === "string" && (ADDENDUM_SECTIONS as readonly string[]).includes(v);
}

export interface AddendumInput { kind: string; section: string | null; body: string }

/** Field-level problems; empty means valid. A correction must say which part it corrects. */
export function validateAddendum(input: AddendumInput): Partial<Record<"kind" | "section" | "body", string>> {
  const e: Partial<Record<"kind" | "section" | "body", string>> = {};
  if (!isKind(input.kind)) e.kind = "Choose whether this is a correction or additional information.";
  if (input.kind === "correction" && !isSection(input.section)) e.section = "Say which part of the note is being corrected.";
  if (input.section && !isSection(input.section)) e.section = "Choose a part of the note.";
  const body = input.body.trim();
  if (body.length < MIN_ADDENDUM_LENGTH) e.body = "Write what changed.";
  else if (body.length > MAX_ADDENDUM_LENGTH) e.body = `Keep it under ${MAX_ADDENDUM_LENGTH} characters.`;
  return e;
}

export function addendumTitle(kind: AddendumKind, section: AddendumSection | null): string {
  if (kind === "correction" && section) return `Correction to ${section}`;
  return section ? `Additional information (${section})` : KIND_LABEL[kind];
}
