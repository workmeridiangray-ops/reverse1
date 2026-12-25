import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** 256 random bits, URL-safe. Shown to the administrator once; only its hash is stored. */
export function newInvitationToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function looksLikeToken(t: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(t);
}
