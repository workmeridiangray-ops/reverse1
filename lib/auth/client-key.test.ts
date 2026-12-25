import { describe, expect, it } from "vitest";
import { clientKey } from "./client-key";

describe("clientKey", () => {
  it("is stable, short and does not contain the address", () => {
    const k = clientKey({ realIp: "203.0.113.7", forwardedFor: null });
    expect(k).toBe(clientKey({ realIp: "203.0.113.7", forwardedFor: null }));
    expect(k).toMatch(/^[0-9a-f]{32}$/);
    expect(k).not.toContain("203");
  });
  it("prefers x-real-ip, then the LAST forwarded entry (the proxy's own), then 'unknown'", () => {
    expect(clientKey({ realIp: "1.1.1.1", forwardedFor: "9.9.9.9" })).toBe(clientKey({ realIp: "1.1.1.1", forwardedFor: null }));
    expect(clientKey({ realIp: null, forwardedFor: "6.6.6.6, 2.2.2.2" })).toBe(clientKey({ realIp: "2.2.2.2", forwardedFor: null }));
    expect(clientKey({ realIp: null, forwardedFor: null })).toBe(clientKey({ realIp: "unknown", forwardedFor: null }));
  });
  it("a client cannot change its bucket by prepending forged forwarded addresses", () => {
    expect(clientKey({ realIp: null, forwardedFor: "1.2.3.4, 2.2.2.2" })).toBe(clientKey({ realIp: null, forwardedFor: "5.6.7.8, 2.2.2.2" }));
  });
});
