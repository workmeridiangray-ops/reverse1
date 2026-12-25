import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
export const dynamic = "force-dynamic";
/** TEMPORARY diagnostic (no secrets): build structure + request headers. Removed after use. */
export async function GET(req: Request) {
  const probe = async (label: string, headers: Record<string, string>, p = "/login") => { try { const r = await fetch(`http://127.0.0.1:${process.env.PORT}${p}`, { headers, redirect: "manual" }); return { label, p, status: r.status, location: r.headers.get("location") }; } catch (e) { return { label, p, error: String(e) }; } };
  const inc = Object.fromEntries(req.headers); delete (inc as any)["host"];
  const probes = [await probe("plain", {}), await probe("plain-terms", {}, "/legal/terms"), await probe("incoming-headers", inc as any), await probe("incoming+host", { ...(inc as any), host: req.headers.get("host") ?? "" }), await probe("xfp-only", { "x-forwarded-proto": "https" }), await probe("xfh-only", { "x-forwarded-host": "forgeline-erp.onrender.com", "x-forwarded-proto": "https" }), await probe("xf-port", { "x-forwarded-port": "10000", "x-forwarded-proto": "https", "x-forwarded-host": "forgeline-erp.onrender.com" })];
  const root = process.cwd(); const read = (p: string) => { try { return fs.readFileSync(path.join(root, p), "utf8"); } catch (e) { return "ERR " + String(e); } };
  const ls = (p: string) => { try { return fs.readdirSync(path.join(root, p)); } catch (e) { return "ERR " + String(e); } };
  const paths = read(".next/server/app-paths-manifest.json");
  const layoutChunks = ls(".next/server/app");
  const tp = read(".next/server/app/(site)/legal/[doc]/page.js"); const li = tp.indexOf("/login");
  const ctxs = (needle: string) => { const out: string[] = []; let i = -1; while (out.length < 6 && (i = tp.indexOf(needle, i + 1)) >= 0) out.push(tp.slice(Math.max(0, i - 150), i + 150)); return out; };
  return NextResponse.json({ redirectCtx: ctxs("redirect"), loginCtxAll: ctxs("\"/login"), cookiesCtx: ctxs("cookies"), pageLen: tp.length, loginCtx: tp.slice(Math.max(0, li - 300), li + 200), skip: tp.indexOf("Skip to content"), sidIdx: tp.indexOf("sid"), probes, cwd: root, nodeEnv: process.env.NODE_ENV, hostname: process.env.HOSTNAME, port: process.env.PORT, envNames: Object.keys(process.env).sort(), headers: Object.fromEntries(req.headers), appPaths: paths.slice(0, 3000), serverApp: layoutChunks, rootLayoutHead: read(".next/server/app/_not-found/page.js").slice(0, 400), middlewareManifest: read(".next/server/middleware-manifest.json").slice(0, 1500) });
}
