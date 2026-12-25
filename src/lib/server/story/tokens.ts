import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config";

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function newStoryId(): string {
  return randomBytes(12).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Compares two secrets in constant time by comparing their fixed-length hashes. */
export function sameSecret(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(hashToken(a), "hex"), Buffer.from(hashToken(b), "hex"));
}

/** Compares a presented token with a stored hash, in constant time. */
export function matchesHash(token: string, storedHash: string): boolean {
  const presented = Buffer.from(hashToken(token), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return stored.length === presented.length && timingSafeEqual(presented, stored);
}

export function isInvited(code: string): boolean {
  // Every configured code is compared, so the time taken does not reveal which one matched.
  let ok = false;
  for (const valid of config().inviteCodes) ok = sameSecret(code, valid) || ok;
  return ok;
}

export type Role = "owner" | "record";

export function roleFor(token: string | null, record: { ownerHash: string; recordHash: string }): Role | null {
  if (!token) return null;
  const owner = matchesHash(token, record.ownerHash);
  const recorder = matchesHash(token, record.recordHash);
  return owner ? "owner" : recorder ? "record" : null;
}
