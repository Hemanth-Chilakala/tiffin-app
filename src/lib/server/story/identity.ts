import { createPublicKey, verify, type webcrypto } from "node:crypto";

type JsonWebKey = webcrypto.JsonWebKey;
import { config } from "../config";

const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

let keys: { at: number; byKid: Map<string, JsonWebKey> } | null = null;

async function googleKeys(force = false): Promise<Map<string, JsonWebKey>> {
  if (!force && keys && Date.now() - keys.at < 60 * 60 * 1000) return keys.byKid;
  const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error("could not fetch Google signing keys");
  const body = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
  keys = { at: Date.now(), byKid: new Map(body.keys.map((k) => [k.kid, k])) };
  return keys.byKid;
}

export interface IdentityClaims {
  iss: string;
  aud: string;
  email?: string;
  email_verified?: boolean;
  exp: number;
  iat: number;
}

/**
 * Verifies the Google identity token Cloud Tasks attaches: RS256 signature, issuer, audience = the worker URL,
 * expiry, and the exact service account. Anything else is refused.
 */
export async function verifyTasksToken(authorization: string | null, now = Date.now()): Promise<boolean> {
  const { workerUrl, tasksServiceAccount } = config().cloud;
  if (!authorization?.startsWith("Bearer ") || !workerUrl || !tasksServiceAccount) return false;
  const [h, p, sig] = authorization.slice(7).split(".");
  if (!h || !p || !sig) return false;
  let header: { alg?: string; kid?: string };
  let claims: IdentityClaims;
  try {
    header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  if (header.alg !== "RS256" || !header.kid) return false;
  let jwk = (await googleKeys()).get(header.kid);
  if (!jwk) jwk = (await googleKeys(true)).get(header.kid);
  if (!jwk) return false;
  const signed = verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(sig, "base64url"));
  if (!signed) return false;
  const seconds = now / 1000;
  return (
    ISSUERS.has(claims.iss) &&
    claims.aud === workerUrl &&
    claims.email === tasksServiceAccount &&
    claims.email_verified === true &&
    claims.exp > seconds &&
    claims.iat < seconds + 300
  );
}
