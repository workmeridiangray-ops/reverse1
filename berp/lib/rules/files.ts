/** Checks an upload by its content, not only its name. Pure. */
const TYPES: Record<string, { mime: string; magic?: number[] }> = {
  pdf: { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] }, png: { mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] }, jpeg: { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] }, webp: { mime: "image/webp", magic: [0x52, 0x49, 0x46, 0x46] },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: [0x50, 0x4b] }, xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: [0x50, 0x4b] },
  csv: { mime: "text/csv" }, txt: { mime: "text/plain" },
};
export const ACCEPT = Object.keys(TYPES).map((t) => "." + t).join(",");
export const MAX_FILE = 3 * 1024 * 1024;
export function checkFile(name: string, bytes: Uint8Array): { mime: string; name: string } | { error: string } {
  if (!bytes.length) return { error: "the file is empty" };
  if (bytes.length > MAX_FILE) return { error: "files can be up to 3 MB" };
  const t = TYPES[name.split(".").pop()?.toLowerCase() ?? ""];
  if (!t) return { error: `allowed types: ${Object.keys(TYPES).join(", ")}` };
  if (t.magic ? !t.magic.every((b, i) => bytes[i] === b) : bytes.includes(0)) return { error: "the file's content does not match its type" };
  const clean = name.replace(/[/\\\p{Cc}]/gu, "_").slice(-150);
  return { mime: t.mime, name: clean };
}
