export const toMin = (t: string) => { const [h, m] = t.split(":"); return Number(h) * 60 + Number(m); };
export const overlaps = (a: { starts: string; ends: string }, b: { starts: string; ends: string }) => toMin(a.starts) < toMin(b.ends) && toMin(b.starts) < toMin(a.ends);
export const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
