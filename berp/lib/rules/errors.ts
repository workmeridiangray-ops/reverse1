/** Turns raw database errors into something a person can act on. Matches on wording only: our own functions reuse the same error codes with clear messages, which must pass through. Pure. */
export function friendly(message: string): string {
  const cons = /constraint "([a-z0-9_]+)"/.exec(message)?.[1] ?? "", words = (s: string) => s.replace(/^(.*)_(key|check|fkey|not_null)\d*$/, "$1").split("_").filter((w) => !["id", "tenant"].includes(w));
  if (/duplicate key/.test(message)) return cons.startsWith("shifts") ? "This person already has a shift starting then." : `This already exists${/(sku|email|code|name|barcode|number|ref|tag|key)/.test(cons) ? `: use a different ${/(sku|email|code|name|barcode|number|ref|tag|key)(?!.*(sku|email|code|name|barcode|number|ref|tag)_)/.exec(cons.replace(/_key$/, ""))?.[1] ?? "value"}` : ""}.`;
  if (/violates check constraint/.test(message)) return `Check the ${words(cons).slice(1).join(" ") || "values"}: what you entered is not allowed there.`;
  if (/null value in column/.test(message)) return `${(/column "([a-z_]+)"/.exec(message)?.[1] ?? "A field").replace(/_/g, " ")} is required.`;
  if (/foreign key constraint/.test(message)) return "This is linked to something that does not exist or is still in use.";
  if (/row-level security|permission denied/.test(message)) return "Your role does not allow this.";
  if (/^invalid input syntax/.test(message)) return "One of the values is missing or in the wrong format.";
  if (/fetch failed|ECONNREFUSED|timeout/i.test(message)) return "We could not reach the server. Please try again.";
  return message;
}
