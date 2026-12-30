import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const lifetime = 24 * 60 * 60 * 1000;

// A disabled account holds a temporary credential until the student chooses a password.
// Only high-entropy random codes use this format. Sign-in accepts scrypt passwords only.
function digest(email: string, code: string, expires: number) {
  return createHash("sha256").update(JSON.stringify([email, code, expires])).digest();
}

export function createInvitation(email: string, now = Date.now()) {
  const code = randomBytes(18).toString("base64url");
  const expires = now + lifetime;
  const credential = `student-invite-v1:${expires}:${digest(email, code, expires).toString("hex")}`;
  return { code, credential };
}

export function validInvitation(email: string, code: string, credential: string, now = Date.now()) {
  const match = /^student-invite-v1:(\d{13}):([a-f0-9]{64})$/.exec(credential);
  if (!match || Number(match[1]) <= now || !/^[\w-]{24}$/.test(code)) return false;
  return timingSafeEqual(digest(email, code, Number(match[1])), Buffer.from(match[2], "hex"));
}
