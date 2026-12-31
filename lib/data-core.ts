import { createHash } from "node:crypto"; import { lookup } from "node:dns/promises"; import { isIP } from "node:net"; import { UserError } from "./errors";
/** Minimal RFC-4180 CSV parser (quotes, escaped quotes, CRLF). Returns header + rows of strings. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = "", q = false; const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) { const c = t[i]!; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((x) => x.trim() !== "")) rows.push(row); row = []; } else cur += c; }
  row.push(cur); if (row.some((x) => x.trim() !== "")) rows.push(row); return rows;
}
export const KINDS = { students: ["student_no", "full_name", "email", "dob", "programme_code", "batch_name"], courses: ["code", "title", "department_code", "credits", "kind"], opening_balances: ["student_no", "amount_rupees", "note"] } as const;
export const IMPORT_TEMPLATES = KINDS;
export type ImportKind = keyof typeof KINDS;
// ---- API keys -----------------------------------------------------------------------------------------------------
export const API_SCOPES = ["students:read", "courses:read", "results:read"] as const;
export const hashKey = (k: string) => createHash("sha256").update(k).digest("hex");
export const WEBHOOK_EVENTS = ["student.enrolled", "registration.created", "results.published", "fee.payment_received"] as const;
export function privateIp(ip: string): boolean {
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip); if (hex) { const n = parseInt(hex[1]!, 16) * 65536 + parseInt(hex[2]!, 16); return privateIp([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".")); }
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip); if (mapped) return privateIp(mapped[1]!); // IPv4 written as IPv6
  if (isIP(ip) === 6) return /^(::1|fc|fd|fe80)/i.test(ip) || ip === "::"; const [a, b] = ip.split(".").map(Number) as [number, number]; return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); }
export async function assertPublicUrl(url: string) { let u: URL; try { u = new URL(url); } catch { throw new UserError("Enter a valid URL.", { url: "Invalid URL." }); }
  if (u.protocol !== "https:" && process.env.NODE_ENV === "production") throw new UserError("Webhook URLs must use https.", { url: "Use https." }); if (!/^https?:$/.test(u.protocol)) throw new UserError("Only http(s) URLs are allowed.", { url: "Use https." });
  if (process.env.NODE_ENV === "production" || process.env.WEBHOOK_BLOCK_PRIVATE === "1") { const ips = isIP(u.hostname) ? [u.hostname] : (await lookup(u.hostname, { all: true }).catch(() => [])).map((x) => x.address); if (!ips.length || ips.some(privateIp)) throw new UserError("That address is not reachable from the public internet.", { url: "Private or unresolvable address." }); } }
