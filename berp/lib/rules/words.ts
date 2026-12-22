/** Amount in words, Indian numbering (thousand, lakh, crore). Pure. 123456 paise-free example: "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six Only". */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) { parts.push(ONES[Math.floor(n / 100)]!, "Hundred"); n %= 100; }
  if (n >= 20) { parts.push(TENS[Math.floor(n / 10)]!); n %= 10; }
  if (n > 0) parts.push(ONES[n]!);
  return parts.join(" ");
}

export function numberToWordsIndian(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999_999) throw new Error("amount out of range");
  if (n === 0) return "Zero";
  const units: [number, string][] = [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"]];
  const parts: string[] = [];
  for (const [size, name] of units) {
    const q = Math.floor(n / size);
    if (q > 0) { parts.push(q >= 100 && name === "Crore" ? numberToWordsIndian(q) : below1000(q), name); n -= q * size; }
  }
  if (n > 0) parts.push(below1000(n));
  return parts.join(" ");
}

/** paise → "Rupees … and … Paise Only" */
export function amountInWords(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) throw new Error("amount must be a non-negative whole number of paise");
  const rupees = Math.floor(paise / 100), ps = paise % 100;
  return `Rupees ${numberToWordsIndian(rupees)}${ps ? ` and ${numberToWordsIndian(ps)} Paise` : ""} Only`;
}
