import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Tx } from "./db"; import { env } from "./env"; import { UserError } from "./errors"; import { limitsFor, usage } from "./tenants";
const ALLOWED: Record<string, { mime: string; magic: (b: Buffer) => boolean }> = {
  pdf: { mime: "application/pdf", magic: (b) => b.subarray(0, 5).toString() === "%PDF-" }, png: { mime: "image/png", magic: (b) => b.subarray(1, 4).toString() === "PNG" },
  jpg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 }, jpeg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 }, csv: { mime: "text/csv", magic: (b) => !b.includes(0) }, txt: { mime: "text/plain", magic: (b) => !b.includes(0) },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
};
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR";
const looksExecutable = (b: Buffer) => (b[0] === 0x4d && b[1] === 0x5a) || (b[0] === 0x7f && b.subarray(1, 4).toString() === "ELF") || b.subarray(0, 2).toString() === "#!";
/** Validates extension AND content, size and quota; rejects executables and the EICAR test signature; stores outside the web root. A production deployment should add a real AV scanner (see docs/OPERATIONS.md). */
/** Optional ClamAV (clamd INSTREAM) scan when CLAMAV_HOST is set. Fails CLOSED in production: if the scanner is configured but unreachable, the upload is refused. */
async function clamScan(buf: Buffer): Promise<void> {
  const host = process.env.CLAMAV_HOST; if (!host) return; const { connect } = await import("node:net"); const port = Number(process.env.CLAMAV_PORT ?? 3310);
  const reply = await new Promise<string>((resolve, reject) => { const sock = connect({ host, port }); let out = ""; const t = setTimeout(() => { sock.destroy(); reject(new Error("timeout")); }, 15000);
    sock.on("error", reject); sock.on("data", (d) => { out += d.toString(); }); sock.on("close", () => { clearTimeout(t); resolve(out); });
    sock.write("zINSTREAM\0"); for (let i = 0; i < buf.length; i += 65536) { const c = buf.subarray(i, i + 65536); const len = Buffer.alloc(4); len.writeUInt32BE(c.length); sock.write(len); sock.write(c); } sock.write(Buffer.alloc(4)); }).catch(() => null);
  if (reply === null) { if (process.env.NODE_ENV === "production") throw new UserError("File scanning is unavailable right now. Please try again shortly."); return; }
  if (/FOUND/.test(reply)) throw new UserError("The file was blocked because it appears to contain malware.");
}
export async function saveUpload(tx: Tx, o: { tenantId: string; userId?: string; file: File; ownerKind: string; ownerId: string; restricted?: boolean }) {
  const f = o.file; if (!f || f.size === 0) throw new UserError("Choose a file to upload."); if (f.size > env.maxUploadBytes) throw new UserError(`The file is too large (limit ${(env.maxUploadBytes / 1048576).toFixed(0)} MB).`);
  const rule = ALLOWED[(f.name.split(".").pop() ?? "").toLowerCase()]; if (!rule) throw new UserError("That file type is not allowed. Upload a PDF, PNG, JPG, DOCX, CSV or TXT file.");
  const buf = Buffer.from(await f.arrayBuffer()); if (!rule.magic(buf)) throw new UserError("The file contents do not match its extension."); await clamScan(buf); if (looksExecutable(buf) || buf.toString("latin1").includes(EICAR)) throw new UserError("This file was rejected by the security screen.");
  const [u, l] = await Promise.all([usage(tx, o.tenantId), limitsFor(tx, o.tenantId)]); if (u.storage_mb + buf.length / 1048576 > l.storage_mb) throw new UserError("Your workspace has run out of storage. Free some space or upgrade your plan.", undefined, "plan_limit");
  const id = randomUUID(); const dir = join(env.uploadDir, o.tenantId); await mkdir(dir, { recursive: true }); await writeFile(join(dir, id), buf, { mode: 0o600 });
  const name = f.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  await tx.exec(`insert into files(id, tenant_id, owner_kind, owner_id, name, mime, size_bytes, sha256, restricted, uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [id, o.tenantId, o.ownerKind, o.ownerId, name, rule.mime, buf.length, createHash("sha256").update(buf).digest("hex"), o.restricted ?? false, o.userId ?? null]);
  return { id, name, size: buf.length };
}
export const readStored = (tenantId: string, id: string) => readFile(join(env.uploadDir, tenantId, id));
