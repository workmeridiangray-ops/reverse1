import qrcode from "qrcode-generator";
/** Standard authenticator-app URI (Key Uri Format). The issuer appears both as the label prefix and as a parameter. */
export function otpauthUri(secret: string, account: string, issuer = "Forgeline") {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
const QUIET = 4;   // blank border the QR standard requires around the code
/** QR code as one SVG path, in module units. Drawn on our own server, so the secret never goes to an image service. */
export function qrPath(text: string): { size: number; d: string } {
  const q = qrcode(0, "M"); q.addData(text, "Byte"); q.make(); const n = q.getModuleCount(); let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) { let w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += `M${x + QUIET} ${y + QUIET}h${w}v1h-${w}z`; x += w - 1; }
  return { size: n + QUIET * 2, d };
}
