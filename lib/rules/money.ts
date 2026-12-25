/** Money is integer paise. Parsing never rounds: more than 2 decimals is an error. */
export function parseMoney(input: string): number | null { const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(input.trim().replace(/,/g, "")); return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : null; }
export function formatMoney(minor: number, currency = "INR"): string { const s = new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 2 }).format(Math.abs(minor) / 100); return minor < 0 ? `−${s}` : s; }
/** GST computed once at invoice time, rounded half-up to the paisa. */
export const gst = (subtotalMinor: number, ratePct = 18) => Math.floor((subtotalMinor * ratePct + 50) / 100);
