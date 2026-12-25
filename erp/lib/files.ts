import "server-only";
import { createHash } from "node:crypto";
import type { Db } from "./db";
import type { TCtx } from "./actions";
import { UserError } from "./errors";
import { usage, subscriptionOf } from "./billing";

import { Socket } from "node:net";
const MAX = 5 * 1024 * 1024;

/** Optional ClamAV (clamd INSTREAM). If CLAMAV_HOST is set, an unreachable scanner REJECTS the upload (fail closed). */
async function scan(buf: Buffer): Promise<void> {
  const host = process.env.CLAMAV_HOST; if (!host) return;
  await new Promise<void>((resolve, reject) => {
    const s = new Socket(); let out = ""; s.setTimeout(10000, () => { s.destroy(); reject(new UserError("Virus scanner timed out; the file was not saved. Try again.")); });
    s.on("error", () => reject(new UserError("Virus scanner unavailable; the file was not saved. Try again shortly.")));
    s.connect(Number(process.env.CLAMAV_PORT ?? 3310), host, () => { s.write("zINSTREAM\0"); for (let o = 0; o < buf.length; o += 65536) { const c = buf.subarray(o, o + 65536); const l = Buffer.alloc(4); l.writeUInt32BE(c.length); s.write(l); s.write(c); } s.write(Buffer.alloc(4)); });
    s.on("data", (d) => { out += d.toString(); }); s.on("close", () => (/FOUND/.test(out) ? reject(new UserError("This file was rejected by the virus scanner.")) : /OK/.test(out) ? resolve() : reject(new UserError("Virus scan was inconclusive; the file was not saved."))));
  });
}
const TYPES: Record<string, { mime: string; magic: (b: Buffer) => boolean }> = {
  pdf: { mime: "application/pdf", magic: (b) => b.subarray(0, 5).toString() === "%PDF-" },
  png: { mime: "image/png", magic: (b) => b[0] === 0x89 && b.subarray(1, 4).toString() === "PNG" },
  jpg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 },
  jpeg: { mime: "image/jpeg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 },
  csv: { mime: "text/csv", magic: (b) => !b.includes(0) },
};
/** Validates extension, size and file signature (not just the declared type), then stores in the database under the tenant. */
export async function saveFile(db: Db, ctx: TCtx, ownerType: string, ownerId: string, file: File): Promise<string> {
  if (file.size > MAX) throw new UserError("That file is larger than 5 MB.", { proof: "Too large" });
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const t = TYPES[ext];
  if (!t) throw new UserError("Only PDF, PNG, JPG or CSV files can be uploaded.", { proof: "Type not allowed" });
  const buf = Buffer.from(await file.arrayBuffer());
  if (!t.magic(buf)) throw new UserError("The file contents do not match its type, so it was rejected.", { proof: "Content mismatch" });
  await scan(buf);
  const sub = await subscriptionOf(db, ctx.tenant.id);
  if (sub) { const u = await usage(db, ctx.tenant.id); if (u.storageMb + Math.ceil(buf.length / 1048576) > sub.max_storage_mb) throw new UserError("Your plan’s storage is full. Upgrade or remove files."); }
  const safeName = file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120);
  const r = await db.query("insert into files(tenant_id,owner_type,owner_id,filename,mime,size_bytes,sha256,data,uploaded_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
    [ctx.tenant.id, ownerType, ownerId, safeName, t.mime, buf.length, createHash("sha256").update(buf).digest("hex"), buf, ctx.user.id]);
  return r.rows[0].id;
}
