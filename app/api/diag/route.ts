import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
export const dynamic = "force-dynamic";
/** TEMPORARY diagnostic (no secrets): build structure + request headers. Removed after use. */
export async function GET(req: Request) {
  const root = process.cwd(); const read = (p: string) => { try { return fs.readFileSync(path.join(root, p), "utf8"); } catch (e) { return "ERR " + String(e); } };
  const ls = (p: string) => { try { return fs.readdirSync(path.join(root, p)); } catch (e) { return "ERR " + String(e); } };
  const paths = read(".next/server/app-paths-manifest.json");
  const layoutChunks = ls(".next/server/app");
  return NextResponse.json({ cwd: root, nodeEnv: process.env.NODE_ENV, hostname: process.env.HOSTNAME, port: process.env.PORT, envNames: Object.keys(process.env).sort(), headers: Object.fromEntries(req.headers), appPaths: paths.slice(0, 3000), serverApp: layoutChunks, rootLayoutHead: read(".next/server/app/_not-found/page.js").slice(0, 400), middlewareManifest: read(".next/server/middleware-manifest.json").slice(0, 1500) });
}
