/**
 * Patient messaging rules. Pure.
 *
 * ============================================================================
 *  CLINICAL / POLICY PLACEHOLDER - REQUIRES CLINICIAN AND CLINIC REVIEW
 * ============================================================================
 * The urgent phrases and the reply-time target below are engineering defaults.
 * A clinician must review what counts as urgent, and the clinic must set its
 * own reply target. Keyword matching is a safety NET, not triage: it will miss
 * things and will flag harmless messages. Messages are never a route for
 * emergencies, and every screen says so.
 * ============================================================================
 *
 *  - Patients write to one of two lanes: ADMINISTRATIVE (reception and
 *    administrators) or MEDICAL (doctors only). Administrators never see
 *    medical messages.
 *  - An urgent-sounding message is WARNED about, never blocked: the patient is
 *    told to call emergency services and may still send it. The staff screen
 *    puts it first. The urgent flag is set by the database from the text, so a
 *    client cannot hide it.
 *  - A reply target applies; threads past it are shown first.
 *
 * PARITY: looksUrgent() and the limits are mirrored by app.looks_urgent() and
 * the triggers; tests/db/messaging-parity.test.ts compares them.
 */
import type { Role } from "./routing";

export const MESSAGING_REVIEW_REQUIRED = true as const;

export type MessageCategory = "admin" | "medical";
export const CATEGORY_LABEL: Readonly<Record<MessageCategory, string>> = {
  admin: "Appointments, bills and paperwork",
  medical: "A question about my health or medicines",
};
export const CATEGORY_HANDLED_BY: Readonly<Record<MessageCategory, string>> = {
  admin: "Reception and administrators",
  medical: "Your doctors",
};

/** PLACEHOLDER: the clinic's own promise to patients. */
export const REPLY_TARGET_HOURS = 48;
export const MAX_NEW_THREADS_PER_DAY = 5;
export const MAX_MESSAGES_PER_HOUR = 20;
export const MAX_BODY_LENGTH = 4000;
export const MAX_SUBJECT_LENGTH = 120;

/** Which staff roles may read and answer a lane. */
export function canHandle(role: Role, category: MessageCategory): boolean {
  return category === "medical" ? role === "doctor" : role === "receptionist" || role === "admin";
}

/**
 * PLACEHOLDER phrases that suggest an emergency, with common misspellings and
 * word endings. Written in the regular-expression subset common to JavaScript
 * and Postgres (no \b, which means backspace in Postgres, and no lookbehind,
 * which older Safari cannot parse).
 *
 * Each entry matches WHOLE words or phrases only: looksUrgent() puts a word
 * boundary on both sides, so "stroke" does not match "backstroke". An ending
 * that should count (pains, suicidal) must therefore be written out.
 *
 * "fitting" is the hard one: it is a seizure in "he is fitting" and harmless in
 * "thanks for fitting in an appointment". It counts only when someone is doing
 * it, or when it stands alone as a sentence.
 */
export const URGENT_PATTERNS: readonly string[] = [
  "chest ?(pains?|painful|pian|tightness|tighness|tightening)",
  "(can[' ]?t|carn'?t|cann?ot|can not|unable to) br(ea|ee|e)th(e|es|s|ing)?",
  "(diff?icult?y|difficulity|trouble|truble|struggling|strugling) (to )?br(ea|ee|e)th(e|es|ing)?",
  "short(ness?)? of br(ea|ee|e)th(e|es|s|ing)?",
  "(severe|sever|heavy|uncontrolled) bl(ee|ea|e)ding|bl(ee|ea|e)ding (heavily|heavly|badly|a ?lot)|won'?t stop bl(ee|ea|e)ding",
  "suicid[a-z]*|sucid(e|al)|suicde|suisid(e|al)|kill (my ?self|me)|end (my life|it all)|self[- ]?harm(s|ed|ing)?|over[- ]?dos(e|es|ed|ing)",
  "uncon(sc|c|s)i?ous|unresponsive(ness)?|pass?ed out|coll?apsed|collasped|s(ei|ie|e)[zs]ures?|having (a )?fit",
  "(is|are|am|was|were|been|started|starting|began|keeps|keeps on|kept|still|just|found|stopped|[a-z]+'s|hes|shes|he|she|they|son|daughter|child|baby|toddler|kid|boy|girl|brother|sister|friend|patient|husband|wife|partner|mum|mom|dad|mother|father|grandma|grandad|grandmother|grandfather) fitt?ing(?! (me|us|him|her|them|you|it|that|into|well|nicely|perfectly|properly|fine|in (with|around|between|an?( [a-z]+)? (appointment|visit|slot|check-?up)))([^a-z0-9]|$))|fitt?ing (uncontrollably|on the floor|since|(for )?[a-z0-9]+ (seconds|secs|minutes|mins))",
  "(^ ?|[a-z0-9]*[.!?,;] ?)fitt?ing(?= ?([.!?,;]|$))",
  "strokes?(?! of (midnight|luck))|storke|(had|having) a stoke|face (is )?droo?ping|slurr?ed spe(e|a)ch",
  "ana(ph|f)[yia]l+a[a-z]*|throat (is )?(closing|swelling|sweling)|(tongue|tounge|lips?|face) (is |are )?(swell?(s|ed|ing)?|swollen)",
  "h(ea|a)rt ?att?acks?",
];

/** Straightens apostrophes and collapses runs of spaces and line breaks. */
const normalise = (text: string): string => text.replace(/[\u2018\u2019\u02bc\u00b4`]/g, "'").replace(/[ \t\r\n\u00a0]+/g, " ");
const COMPILED = URGENT_PATTERNS.map((p) => new RegExp(`(^|[^a-z0-9])(${p})($|[^a-z0-9])`, "i"));

export function looksUrgent(text: string): boolean {
  const t = normalise(text);
  return COMPILED.some((re) => re.test(t));
}

export function validateNewThread(input: { category: string; subject: string; body: string }): Partial<Record<"category" | "subject" | "body", string>> {
  const e: Partial<Record<"category" | "subject" | "body", string>> = {};
  if (input.category !== "admin" && input.category !== "medical") e.category = "Choose who your message is for.";
  const subject = input.subject.trim();
  if (!subject) e.subject = "Give your message a short title.";
  else if (subject.length > MAX_SUBJECT_LENGTH) e.subject = `Keep the title under ${MAX_SUBJECT_LENGTH} characters.`;
  const body = input.body.trim();
  if (!body) e.body = "Write your message.";
  else if (body.length > MAX_BODY_LENGTH) e.body = `Keep your message under ${MAX_BODY_LENGTH} characters.`;
  return e;
}

export function validateReply(body: string): string | null {
  const b = body.trim();
  if (!b) return "Write a message.";
  if (b.length > MAX_BODY_LENGTH) return `Keep it under ${MAX_BODY_LENGTH} characters.`;
  return null;
}

export type ReplyState = "none" | "ok" | "due_soon" | "overdue";

/** How the clinic is doing against its reply target for a thread waiting on staff. */
export function replyState(waitingSince: Date | string | null, now: Date, targetHours = REPLY_TARGET_HOURS): { state: ReplyState; hoursWaiting: number } {
  if (!waitingSince) return { state: "none", hoursWaiting: 0 };
  const hours = Math.max(0, (now.getTime() - new Date(waitingSince).getTime()) / 3_600_000);
  const state: ReplyState = hours >= targetHours ? "overdue" : hours >= targetHours * 0.75 ? "due_soon" : "ok";
  return { state, hoursWaiting: Math.floor(hours) };
}

export function describeWait(hours: number): string {
  if (hours < 1) return "less than an hour";
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"}`;
  return `${Math.floor(hours / 24)} days`;
}

export interface QueueThread {
  id: string;
  urgent: boolean;
  awaiting: "staff" | "patient";
  waitingSince: string | null;
  lastMessageAt: string;
  status: "open" | "closed";
}

/**
 * Staff queue order: open threads waiting on staff first (urgent, then overdue,
 * then longest-waiting), then threads waiting on the patient, then closed.
 */
export function sortQueue<T extends QueueThread>(threads: readonly T[], now: Date): T[] {
  const rank = (t: T): number => {
    if (t.status === "closed") return 4;
    if (t.awaiting === "patient") return 3;
    if (t.urgent) return 0;
    return replyState(t.waitingSince, now).state === "overdue" ? 1 : 2;
  };
  return [...threads].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (rank(a) <= 2) return new Date(a.waitingSince ?? a.lastMessageAt).getTime() - new Date(b.waitingSince ?? b.lastMessageAt).getTime();
    return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
  });
}
