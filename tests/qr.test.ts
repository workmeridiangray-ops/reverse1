import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import { otpauthUri, qrPath } from "@/lib/domain/qr";
import { newTotpSecret } from "@/lib/server/crypto";
/** Paint the SVG path into pixels and read it back with an independent decoder, as a phone camera would. */
const scan = (text: string) => {
  const { size, d } = qrPath(text), k = 4, w = size * k, px = new Uint8ClampedArray(w * w * 4).fill(255);
  for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1/g)) for (let y = +m[2]! * k; y < (+m[2]! + 1) * k; y++) for (let x = +m[1]! * k; x < (+m[1]! + +m[3]!) * k; x++) px.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
  return jsQR(px, w, w)?.data;
};
describe("two-factor QR code", () => {
  it("decodes back to the exact setup link, for short and long addresses", () => {
    for (const mail of ["a@b.in", "asha+shop floor@example.co.in", "x".repeat(120) + "@example.com"]) { const uri = otpauthUri(newTotpSecret(), mail); expect(scan(uri)).toBe(uri); }
  });
  it("carries what authenticator apps need, with the address escaped", () => {
    const u = new URL(otpauthUri("ABCDEFGH234567", "a+b@x.in")); expect(u.pathname).toContain("Forgeline:a%2Bb%40x.in"); expect(Object.fromEntries(u.searchParams)).toEqual({ secret: "ABCDEFGH234567", issuer: "Forgeline", algorithm: "SHA1", digits: "6", period: "30" });
  });
});
