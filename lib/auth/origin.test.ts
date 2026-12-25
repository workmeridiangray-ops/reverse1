import { describe, expect, it } from "vitest";
import { resolveOrigin } from "./origin";

const base = { host: "evil.example", proto: "https", production: true } as const;

describe("invitation link origin", () => {
  it("uses the configured address and ignores request headers", () => {
    expect(resolveOrigin({ ...base, configured: "https://clinic.example.com" })).toEqual({ ok: true, origin: "https://clinic.example.com" });
    expect(resolveOrigin({ ...base, configured: " https://clinic.example.com/some/path/ " })).toEqual({ ok: true, origin: "https://clinic.example.com" });
  });
  it("in production, refuses to guess from the request", () => {
    const r = resolveOrigin({ ...base, configured: undefined });
    expect(r.ok).toBe(false);
    expect(resolveOrigin({ ...base, configured: "  " }).ok).toBe(false);
  });
  it("rejects an invalid or non-web address", () => {
    expect(resolveOrigin({ ...base, configured: "not a url" }).ok).toBe(false);
    expect(resolveOrigin({ ...base, configured: "javascript:alert(1)" }).ok).toBe(false);
    expect(resolveOrigin({ ...base, configured: "ftp://clinic.example.com" }).ok).toBe(false);
  });
  it("in development, falls back to the request host, but only a plausible one", () => {
    expect(resolveOrigin({ configured: undefined, host: "localhost:3000", proto: null, production: false })).toEqual({ ok: true, origin: "http://localhost:3000" });
    expect(resolveOrigin({ configured: undefined, host: "dev.local", proto: "https", production: false })).toEqual({ ok: true, origin: "https://dev.local" });
    expect(resolveOrigin({ configured: undefined, host: "a.b/evil?x=", proto: "https", production: false })).toEqual({ ok: true, origin: "https://localhost:3000" });
  });
});
