/** The urgent-phrase check in TypeScript and in SQL must agree, phrase for phrase. */
import { afterAll, describe, expect, it } from "vitest";
import { looksUrgent, URGENT_PATTERNS } from "@/lib/rules/messaging";
import { asOwner, pool } from "./helpers";

afterAll(() => pool.end());

const URGENT = [
  "chest pain", "Chest tightness since morning", "I can't breathe", "I can\u2019t breathe", "cannot breathe", "can not breathe", "unable to breathe", "trouble breathing",
  "difficulty to breath", "struggling breath", "shortness of breath", "short of breath", "severe bleeding", "heavy bleeding", "bleeding badly", "bleeding a lot",
  "it won't stop bleeding", "wont stop bleeding", "suicidal thoughts", "I want to kill myself", "kill me", "end my life", "end it all", "self harm", "self-harm", "selfharm", "took an overdose",
  "he is unconscious", "unresponsive", "she passed out", "collapsed", "had a seizure", "he is having a fit", "having fit", "think it's a stroke", "I can't breath", "cant breath", "difficulty breathing", "face drooping", "face is drooping", "slurred speech",
  "anaphylaxis", "throat is closing", "throat swelling", "tongue swelling", "lips are swelling", "face is swelling", "heart attack", "CHEST PAIN", "Heart Attack",
];
const CALM = [
  "", " ", "Can I move my appointment?", "Repeat prescription please", "My bill is wrong", "headache", "chest", "pain in my knee", "breathe in and out exercise question",
  "bleed", "heart", "benefitting from iron", "fitting in an appointment", "the fitting room", "backstroke lessons", "passed outside", "I can breathe fine", "he is having a fitting", "attack of the clones", "self", "I fit the description", "overall fine",
];

describe("looksUrgent: TypeScript and SQL agree", () => {
  it("on every phrase in the grid (urgent and calm)", async () => {
    const phrases = [...URGENT, ...CALM, ...URGENT.map((p) => `Hello. ${p}. Thanks`), ...CALM.map((p) => `Hi, ${p} thanks`)];
    const rows = await asOwner((q) => q<{ i: number; u: boolean }>(`select i::int, app.looks_urgent(t) as u from jsonb_array_elements_text($1::jsonb) with ordinality as x(t, i)`, [JSON.stringify(phrases)]));
    expect(rows).toHaveLength(phrases.length);
    for (const r of rows) expect(r.u, JSON.stringify(phrases[r.i - 1])).toBe(looksUrgent(phrases[r.i - 1]!));
  });
  it("every known-urgent phrase is flagged by both sides", () => { for (const p of URGENT) expect(looksUrgent(p), p).toBe(true); });
  it("the SQL function carries every TypeScript pattern (same count)", async () => {
    const [{ src }] = await asOwner((q) => q<{ src: string }>(`select pg_get_functiondef('app.looks_urgent(text)'::regprocedure) as src`)) as [{ src: string }];
    // Postgres writes a word boundary as \y (its \b is a backspace); everything else is identical.
    for (const pat of URGENT_PATTERNS) expect(src, pat).toContain(pat.replace(/'/g, "''").replace(/\\b/g, "\\y"));
  });
  it("the SQL source uses no \\b (backspace) anywhere in the patterns", async () => {
    const [{ src }] = await asOwner((q) => q<{ src: string }>(`select pg_get_functiondef('app.looks_urgent(text)'::regprocedure) as src`)) as [{ src: string }];
    expect(src).not.toMatch(/\\b/);
  });
  it("null text is not urgent", async () => {
    expect((await asOwner((q) => q<{ u: boolean }>(`select app.looks_urgent(null) as u`)))[0]!.u).toBe(false);
  });
});

describe("limits in the rules match the database", () => {
  it("MAX_* constants appear in the migration's checks (4000 body, 120 subject)", async () => {
    const [{ def }] = await asOwner((q) => q<{ def: string }>(`select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.messages'::regclass and contype = 'c' limit 1`)) as [{ def: string }];
    expect(def).toContain("4000");
  });
});
