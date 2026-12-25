import { createHmac, randomBytes } from "node:crypto";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(buf: Buffer): string { let bits = 0, value = 0, out = ""; for (const b of buf) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]; return out; }
export function base32Decode(s: string): Buffer { let bits = 0, value = 0; const out: number[] = []; for (const ch of s.replace(/=+$/, "").toUpperCase()) { const i = ALPHABET.indexOf(ch); if (i < 0) throw new Error("bad base32"); value = (value << 5) | i; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
export const newTotpSecret = () => base32Encode(randomBytes(20));
export function totpAt(secret: string, timeMs: number, step = 30): string {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(timeMs / 1000 / step)));
  const h = createHmac("sha1", base32Decode(secret)).update(buf).digest(); const o = h[h.length - 1]! & 15;
  return String((((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!) % 1_000_000).padStart(6, "0");
}
export function verifyTotp(secret: string, code: string, nowMs = Date.now()): boolean { const c = code.replace(/\s/g, ""); return /^\d{6}$/.test(c) && [-1, 0, 1].some((d) => totpAt(secret, nowMs + d * 30_000) === c); }
export const otpauthUri = (secret: string, account: string, issuer = "CampusRun") => `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
