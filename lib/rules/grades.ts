/** Grade, GPA, attendance, eligibility and fee-dues rules. Pure; parameterised by a regulation version. */
export interface GradeBand { min: number; grade: string; points: number }
export interface RegulationRules { grade_scale: GradeBand[]; pass_total_pct: number; pass_external_pct: number; gpa_decimals: number; repeat_policy: "latest" | "best"; attendance_min_pct: number; min_credits_per_term: number; max_credits_per_term: number }
export interface ComponentDef { id: string; kind: "internal" | "external"; weight_pct: number; max_marks: number }
export interface MarkEntry { component_id: string; state: "entered" | "absent" | "withheld"; marks: number | null; moderated_marks: number | null }
export type Outcome = "pass" | "fail" | "absent" | "withheld" | "incomplete";
export interface Computed { total_pct: number | null; grade: string | null; grade_points: number | null; outcome: Outcome }

export function roundHalfUp(x: number, d: number): number { const f = 10 ** d; return (Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9)) / f; }
export function validateGradeScale(scale: GradeBand[]): string | null {
  if (!Array.isArray(scale) || scale.length < 2) return "Grade scale needs at least two bands.";
  for (let i = 0; i < scale.length; i++) { const b = scale[i]!; if (typeof b.grade !== "string" || !b.grade || typeof b.min !== "number" || typeof b.points !== "number") return "Each band needs min, grade and points."; if (i > 0 && b.min >= scale[i - 1]!.min) return "Bands must be in strictly descending order of minimum."; }
  return scale[scale.length - 1]!.min !== 0 ? "The lowest band must start at 0." : null;
}
export const gradeFor = (pct: number, scale: GradeBand[]): GradeBand => scale.find((b) => pct >= b.min) ?? scale[scale.length - 1]!;

/** Weighted total. Absent → 'absent'; withheld → 'withheld'; missing marks → 'incomplete' (never a fail). */
export function computeResult(components: ComponentDef[], marks: MarkEntry[], rules: RegulationRules): Computed {
  const by = new Map(marks.map((m) => [m.component_id, m]));
  let total = 0, ext: number | null = null, anyAbsent = false;
  for (const c of components) {
    const m = by.get(c.id);
    if (!m) return { total_pct: null, grade: null, grade_points: null, outcome: "incomplete" };
    if (m.state === "withheld") return { total_pct: null, grade: null, grade_points: null, outcome: "withheld" };
    if (m.state === "absent") { anyAbsent = true; continue; }
    const raw = m.moderated_marks ?? m.marks;
    if (raw === null) return { total_pct: null, grade: null, grade_points: null, outcome: "incomplete" };
    const pct = (Math.min(raw, c.max_marks) / c.max_marks) * 100;
    total += (pct * c.weight_pct) / 100; if (c.kind === "external") ext = pct;
  }
  if (anyAbsent) return { total_pct: null, grade: "AB", grade_points: 0, outcome: "absent" };
  const t = roundHalfUp(total, 2);
  if (!(t >= rules.pass_total_pct && (ext === null || ext + 1e-9 >= rules.pass_external_pct))) return { total_pct: t, grade: "F", grade_points: 0, outcome: "fail" };
  const b = gradeFor(t, rules.grade_scale);
  return { total_pct: t, grade: b.grade, grade_points: b.points, outcome: "pass" };
}
export interface CreditResult { course_id: string; credits: number; grade_points: number | null; outcome: Outcome; term_order: number }
/** GPA over graded (pass/fail) results only; withheld/absent/incomplete are excluded, never zero. */
export function gpa(results: CreditResult[], decimals: number): number | null {
  const g = results.filter((r) => (r.outcome === "pass" || r.outcome === "fail") && r.grade_points !== null && r.credits > 0);
  const c = g.reduce((s, r) => s + r.credits, 0); if (!c) return null;
  return roundHalfUp(g.reduce((s, r) => s + r.credits * (r.grade_points as number), 0) / c, decimals);
}
function chosen(results: CreditResult[], policy: "latest" | "best") {
  const m = new Map<string, CreditResult>();
  for (const r of [...results].sort((a, b) => a.term_order - b.term_order)) { const cur = m.get(r.course_id); if (!cur || policy === "latest" || (r.grade_points ?? -1) >= (cur.grade_points ?? -1)) m.set(r.course_id, r); }
  return [...m.values()];
}
export const cgpa = (results: CreditResult[], rules: Pick<RegulationRules, "gpa_decimals" | "repeat_policy">) => gpa(chosen(results, rules.repeat_policy), rules.gpa_decimals);
export const creditsEarned = (results: CreditResult[], policy: "latest" | "best" = "latest") => chosen(results, policy).filter((r) => r.outcome === "pass").reduce((s, r) => s + r.credits, 0);

export interface AttendanceRow { status: "present" | "absent" | "late" | "excused"; held: boolean; on: string }
/** Counts only held sessions on/after enrolment; excused leave the denominator; late counts as present. */
export function attendancePct(rows: AttendanceRow[], from?: string | null) {
  let attended = 0, counted = 0;
  for (const r of rows) { if (!r.held || (from && r.on < from) || r.status === "excused") continue; counted++; if (r.status === "present" || r.status === "late") attended++; }
  return { pct: counted === 0 ? null : roundHalfUp((attended / counted) * 100, 2), attended, counted };
}
export function examEligibility(i: { attendancePct: number | null; minPct: number; duesMinor: number; hasException: boolean }) {
  const reasons: string[] = [];
  if (i.attendancePct !== null && i.attendancePct < i.minPct) reasons.push(`Attendance ${i.attendancePct.toFixed(2)}% is below the required ${i.minPct}%`);
  if (i.duesMinor > 0) reasons.push("Outstanding dues");
  if (!reasons.length) return { eligible: true, reasons };
  return i.hasException ? { eligible: true, reasons: reasons.map((r) => `${r} (authorised exception)`) } : { eligible: false, reasons };
}
export function checkRegistration(i: { currentCredits: number; addCredits: number; minCredits: number; maxCredits: number; missingPrereqs: string[]; alreadyPassed: boolean; repeatAllowed: boolean }) {
  const blocking: string[] = [], warnings: string[] = [];
  if (i.currentCredits + i.addCredits > i.maxCredits) blocking.push(`Would exceed the ${i.maxCredits}-credit limit for the term (${i.currentCredits + i.addCredits}).`);
  if (i.missingPrereqs.length) blocking.push(`Prerequisites not passed: ${i.missingPrereqs.join(", ")}.`);
  if (i.alreadyPassed && !i.repeatAllowed) blocking.push("You have already passed this course.");
  if (i.currentCredits + i.addCredits < i.minCredits) warnings.push(`Below the ${i.minCredits}-credit minimum so far (${i.currentCredits + i.addCredits}).`);
  return { blocking, warnings };
}
export function meritRank<T extends { id: string; score: number | null }>(rows: T[]): Array<T & { rank: number }> {
  const s = [...rows].filter((r) => r.score !== null).sort((a, b) => (b.score as number) - (a.score as number)); let rank = 0, prev: number | null = null, seen = 0;
  return s.map((r) => { seen++; if (r.score !== prev) { rank = seen; prev = r.score; } return { ...r, rank }; });
}
export interface LedgerTotals { demand: number; adjustment: number; concession: number; scholarship_award: number; payment: number; refund: number; sponsor_receipt: number }
/** Sponsor receipts settle sponsor receivables, not the student's dues. */
export const dues = (t: LedgerTotals) => t.demand + t.adjustment - t.concession - t.scholarship_award - t.payment + t.refund;
