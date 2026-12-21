import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_SECONDS = 3600;
export const SESSION_COOKIE = "sms_session";

type TokenPayload = { sub: string; iat: number; exp: number; nonce: string; stamp: string };
type SessionAccount = { id: string; passwordHash: string; role: string; updatedAt: Date };

export function parseSessionSecret(value: string | undefined): Buffer {
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error("SMS_SESSION_SECRET must be a private 32-byte random hex value.");
  }
  return Buffer.from(value, "hex");
}

function mac(key: Buffer, purpose: string, value: string): string {
  return createHmac("sha256", key).update(purpose).update("\0").update(value).digest("base64url");
}

function sameSignature(one: string, two: string): boolean {
  const a = Buffer.from(one, "utf8");
  const b = Buffer.from(two, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

// Bind a session to the current account credentials, role and update timestamp.
// A password change, role change or account update invalidates prior tokens.
function stamp(account: SessionAccount, key: Buffer): string {
  return mac(key, "sms-account-v1", JSON.stringify([account.id, account.role, account.passwordHash, account.updatedAt.toISOString()]));
}

export function issueSession(account: SessionAccount, key: Buffer, now = Math.floor(Date.now() / 1000)): string {
  const payload: TokenPayload = {
    sub: account.id, iat: now, exp: now + SESSION_SECONDS,
    nonce: randomBytes(16).toString("hex"), stamp: stamp(account, key),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${mac(key, "sms-session-v1", encoded)}`;
}

export function verifySession(token: string, key: Buffer, now = Math.floor(Date.now() / 1000)): TokenPayload | null {
  if (typeof token !== "string" || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return null;
  if (!sameSignature(mac(key, "sms-session-v1", parts[0]), parts[1])) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as TokenPayload;
    if (typeof data.sub !== "string" || !data.sub || data.sub.length > 255
      || !Number.isSafeInteger(data.iat) || !Number.isSafeInteger(data.exp)
      || data.iat > now || data.exp <= now || data.exp - data.iat !== SESSION_SECONDS
      || typeof data.nonce !== "string" || !/^[a-f0-9]{32}$/.test(data.nonce)
      || typeof data.stamp !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(data.stamp)) return null;
    return data;
  } catch { return null; }
}

export function sessionMatchesAccount(payload: TokenPayload, account: SessionAccount, key: Buffer): boolean {
  return payload.sub === account.id && sameSignature(payload.stamp, stamp(account, key));
}
