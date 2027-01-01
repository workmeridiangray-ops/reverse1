export const toMin = (t: string) => { const [h, m] = t.split(":"); return Number(h) * 60 + Number(m); };
export const overlaps = (a: { starts: string; ends: string }, b: { starts: string; ends: string }) => toMin(a.starts) < toMin(b.ends) && toMin(b.starts) < toMin(a.ends);
export const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Institutions work in India time; the server may run in any zone (usually UTC). */
export const TZ = "Asia/Kolkata";
const OFFSET = "+05:30"; // India has no daylight saving
/** Today's date in India, as YYYY-MM-DD. The server's own clock is usually five and a half hours behind. */
export const today = (offsetDays = 0) => new Date(Date.now() + 5.5 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
/** What someone typed into a date-and-time box, as an instant. Null when it is not a real date and time. */
export function parseLocalDateTime(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) return null;
  const d = new Date(s + OFFSET); if (isNaN(+d)) return null;
  return new Date(+d + 5.5 * 3_600_000).toISOString().slice(0, 10) === s.slice(0, 10) ? d : null;
}
