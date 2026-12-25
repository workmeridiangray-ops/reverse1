/** Quantities typed as "24" or "2 box". Converts to the item's base unit exactly, or explains why it cannot. Pure. */
export function parseQty(input: string, units: Record<string, string | number> = {}): { qty: number; error?: undefined } | { qty?: undefined; error: string } {
  const m = /^(\d+(?:\.\d{1,3})?)\s*([^\d\s].*)?$/.exec(input.trim());
  if (!m) return { error: "enter a quantity above zero (up to 3 decimals)" };
  const milli = (s: string) => { const [w, f = ""] = s.split("."); return BigInt(w!) * 1000n + BigInt(f.padEnd(3, "0")); };
  let q = milli(m[1]!);
  const unit = m[2]?.trim().toLowerCase();
  if (unit) {
    const key = Object.keys(units).find((u) => u.toLowerCase() === unit);
    if (!key) return { error: `unknown unit "${unit}"${Object.keys(units).length ? `; use ${Object.keys(units).join(" or ")}` : ""}` };
    const p = q * milli(String(units[key]));
    if (p % 1000n !== 0n) return { error: `${input.trim()} does not convert to a whole number of thousandths` };
    q = p / 1000n;
  }
  if (q <= 0n) return { error: "enter a quantity above zero (up to 3 decimals)" };
  return { qty: Number(q) / 1000 };
}
