import { describe, expect, it } from "vitest";
import { parseLocalDateTime } from "./time";
import { privateIp } from "../data-core";
describe("local date and time", () => {
  it("is read as India time", () => { expect(parseLocalDateTime("2026-08-01T00:15")?.toISOString()).toBe("2026-07-31T18:45:00.000Z"); });
  it("rejects dates that do not exist", () => { for (const s of ["2026-02-30T10:00", "2026-13-01T10:00", "tomorrow", "2026-08-01"]) expect(parseLocalDateTime(s)).toBeNull(); });
});
describe("private addresses", () => {
  it("are recognised in IPv4, IPv6 and IPv4-in-IPv6 form", () => { for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:a9fe:a9fe"]) expect(privateIp(ip), ip).toBe(true); for (const ip of ["8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8", "::ffff:808:808"]) expect(privateIp(ip), ip).toBe(false); });
});
