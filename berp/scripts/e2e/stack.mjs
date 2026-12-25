// Local test stack: stands in for Supabase's public URL.
//   /rest/v1/*  → real PostgREST (real schema, real RLS, real JWT role switching)
//   /auth/v1/*  → minimal GoTrue stand-in (password, signup, refresh, reset links, TOTP factors, sessions) backed by auth.*
// Only authentication is simulated. Used by scripts/e2e/run.sh; never deployed.
import http from "node:http";
import crypto from "node:crypto";
import pg from "pg";

const { PG_URL, JWT_SECRET, POSTGREST_URL = "http://127.0.0.1:3001", PORT = "54321" } = process.env;
const db = new pg.Pool({ connectionString: PG_URL, max: 3 });
await db.query("create schema if not exists e2e; create table if not exists e2e.passwords (user_id uuid primary key, salt text, hash text); create table if not exists e2e.meta (user_id uuid primary key, meta jsonb); create table if not exists e2e.links (hash text primary key, user_id uuid, used boolean default false); create table if not exists e2e.secrets (factor_id uuid primary key, secret text)");

const b64 = (b) => Buffer.from(b).toString("base64url");
const sign = (claims) => { const h = b64(JSON.stringify({ alg: "HS256", typ: "JWT" })), p = b64(JSON.stringify(claims)); return `${h}.${p}.${crypto.createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest("base64url")}`; };
const verify = (t) => { try { const [h, p, s] = t.split("."); const ok = crypto.createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest("base64url") === s; const c = JSON.parse(Buffer.from(p, "base64url")); return ok && c.exp > Date.now() / 1000 ? c : null; } catch { return null; } };
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString("hex");
const userObj = async (u) => {
  const [{ rows: f }, { rows: m }] = await Promise.all([db.query("select id, status from auth.mfa_factors where user_id=$1", [u.id]), db.query("select meta from e2e.meta where user_id=$1", [u.id])]), at = new Date().toISOString();
  return { id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: at, app_metadata: { provider: "email" }, user_metadata: m[0]?.meta ?? {}, created_at: at, factors: f.map((x) => ({ ...x, factor_type: "totp", friendly_name: "Authenticator", created_at: at, updated_at: at })) };
};
const session = async (u, { sid, aal = "aal1", ua } = {}) => {
  sid ??= (await db.query("insert into auth.sessions (user_id, user_agent) values ($1,$2) returning id", [u.id, ua ?? null])).rows[0].id;
  const now = Math.floor(Date.now() / 1000), claims = { sub: u.id, session_id: sid, aal, amr: [{ method: aal === "aal2" ? "totp" : "password", timestamp: now }] };
  return { access_token: sign({ ...claims, role: "authenticated", aud: "authenticated", email: u.email, exp: now + 3600 }), token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: sign({ ...claims, typ: "refresh", exp: now + 86400 * 7, n: crypto.randomUUID() }), user: await userObj(u) };
};
/** RFC 6238 codes, same as a phone app. The secret is hex here because the test computes its own codes. */
const totp = (secret, t = Date.now()) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(t / 30000))); const h = crypto.createHmac("sha1", Buffer.from(secret, "hex")).update(c).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0"); };
const setPassword = async (id, pw) => { const salt = crypto.randomBytes(8).toString("hex"); await db.query("insert into e2e.passwords values ($1,$2,$3) on conflict (user_id) do update set salt=excluded.salt, hash=excluded.hash", [id, salt, hash(pw, salt)]); };
const send = (res, code, body, headers = {}) => { res.writeHead(code, { "content-type": "application/json", ...headers }); res.end(body === undefined ? "" : JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c))); });

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname.startsWith("/rest/v1/")) {
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : await readBody(req);
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !["host", "connection", "content-length"].includes(k)));
      const r = await fetch(POSTGREST_URL + url.pathname.slice("/rest/v1".length) + url.search, { method: req.method, headers, body });
      const out = Buffer.from(await r.arrayBuffer());
      const rh = Object.fromEntries([...r.headers].filter(([k]) => !["content-encoding", "transfer-encoding", "connection"].includes(k)));
      res.writeHead(r.status, { ...rh, "content-length": out.length }); return res.end(out);
    }
    if (!url.pathname.startsWith("/auth/v1/")) return send(res, 404, { message: "not found" });
    const route = url.pathname.slice("/auth/v1".length);
    const ua = req.headers["user-agent"], body = ["POST", "PUT"].includes(req.method) ? JSON.parse((await readBody(req)).toString() || "{}") : {};
    if (route === "/signup") {
      const email = String(body.email ?? "").toLowerCase();
      if ((await db.query("select 1 from auth.users where lower(email)=$1", [email])).rowCount) return send(res, 422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
      const { rows: [u] } = await db.query("insert into auth.users (email) values ($1) returning id, email", [email]);
      await setPassword(u.id, body.password); await db.query("insert into e2e.meta values ($1,$2)", [u.id, body.data ?? {}]);
      return send(res, 200, await session(u, { ua }));
    }
    if (route === "/token" && url.searchParams.get("grant_type") === "password") {
      const { rows: [u] } = await db.query("select u.id, u.email, p.salt, p.hash from auth.users u join e2e.passwords p on p.user_id = u.id where lower(u.email)=$1", [String(body.email ?? "").toLowerCase()]);
      if (!u || hash(body.password ?? "", u.salt) !== u.hash) return send(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
      return send(res, 200, await session(u, { ua }));
    }
    if (route === "/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const c = verify(body.refresh_token ?? ""); if (!c || c.typ !== "refresh") return send(res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
      const { rows: [u] } = await db.query("select id, email from auth.users where id=$1", [c.sub]);
      const live = (await db.query("select 1 from auth.sessions where id=$1", [c.session_id])).rowCount;
      return u && live ? send(res, 200, await session(u, { sid: c.session_id, aal: c.aal })) : send(res, 400, { code: 400, error_code: "session_not_found", msg: "Session gone" });
    }
    if (route === "/recover") {
      const { rows: [u] } = await db.query("select id from auth.users where lower(email)=$1", [String(body.email ?? "").toLowerCase()]);
      if (u) await db.query("insert into e2e.links (hash, user_id) values ($1,$2)", [crypto.randomBytes(16).toString("hex"), u.id]);
      return send(res, 200, {});
    }
    if (route === "/e2e-last-link") { const { rows } = await db.query("select l.hash from e2e.links l join auth.users u on u.id=l.user_id where u.email=$1 and not used", [url.searchParams.get("email")]); return send(res, 200, rows[0] ?? {}); } // stands in for the inbox
    if (route === "/verify" && req.method === "POST") {
      const { rows: [l] } = await db.query("update e2e.links set used=true where hash=$1 and not used returning user_id", [body.token_hash]);
      if (!l) return send(res, 403, { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" });
      const { rows: [u] } = await db.query("select id, email from auth.users where id=$1", [l.user_id]); return send(res, 200, await session(u, { ua }));
    }
    const c = verify((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!c || c.role !== "authenticated") return send(res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    if (!(await db.query("select 1 from auth.sessions where id=$1", [c.session_id])).rowCount) return send(res, 403, { code: 403, error_code: "session_not_found", msg: "Session gone" });
    const { rows: [me] } = await db.query("select id, email from auth.users where id=$1", [c.sub]);
    if (!me) return send(res, 401, { msg: "user not found" });
    if (route === "/user") { if (req.method === "PUT" && body.password) await setPassword(me.id, body.password); return send(res, 200, await userObj(me)); }
    if (route === "/logout") {
      const scope = url.searchParams.get("scope") ?? "global";
      await db.query(`delete from auth.sessions where user_id=$1 and ($2='global' or ($2='others') = (id<>$3))`, [me.id, scope, c.session_id]); return send(res, 204);
    }
    if (route === "/factors" && req.method === "POST") {
      const { rows: [f] } = await db.query("insert into auth.mfa_factors (user_id) values ($1) returning id", [me.id]), secret = crypto.randomBytes(20).toString("hex"); await db.query("insert into e2e.secrets values ($1,$2)", [f.id, secret]);
      return send(res, 200, { id: f.id, type: "totp", friendly_name: "Authenticator", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h5v5H0z"/></svg>', secret, uri: "otpauth://totp/test" } });
    }
    const fm = /^\/factors\/([0-9a-f-]{36})(\/challenge|\/verify)?$/.exec(route);
    if (fm && (await db.query("select 1 from auth.mfa_factors where id=$1 and user_id=$2", [fm[1], me.id])).rowCount) {
      if (req.method === "DELETE") { await db.query("delete from auth.mfa_factors where id=$1", [fm[1]]); return send(res, 200, { id: fm[1] }); }
      if (fm[2] === "/challenge") return send(res, 200, { id: crypto.randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
      const { rows: [x] } = await db.query("select secret from e2e.secrets where factor_id=$1", [fm[1]]);
      if (![0, -30000].some((d) => totp(x.secret, Date.now() + d) === body.code)) return send(res, 422, { code: 422, error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
      await db.query("update auth.mfa_factors set status='verified' where id=$1", [fm[1]]); return send(res, 200, await session(me, { sid: c.session_id, aal: "aal2" }));
    }
    return send(res, 404, { msg: "unsupported auth route " + route });
  } catch (e) { console.error(e); send(res, 500, { msg: String(e.message) }); }
}).listen(Number(PORT), "127.0.0.1", () => console.log("stack listening on", PORT));
