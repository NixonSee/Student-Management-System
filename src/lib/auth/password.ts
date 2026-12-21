import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// OWASP scrypt parameters for applications without Argon2.
// Versioned format makes future work-factor upgrades explicit.
const options = { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const format = "scrypt-v1";
const hashLength = 64;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, hashLength, options, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

export function acceptablePassword(password: string): boolean {
  return typeof password === "string" && Array.from(password).length >= 15
    && Array.from(password).length <= 128 && Buffer.byteLength(password, "utf8") <= 512;
}

export async function hashPassword(password: string): Promise<string> {
  if (!acceptablePassword(password)) throw new Error("Use a password with 15–128 characters.");
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `${format}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

// Dummy derivation for unknown accounts or unsupported hashes reduces timing
// differences. Old disabled fixture hashes are deliberately not usable.
export async function verifyPassword(password: string, storedHash?: string | null): Promise<boolean> {
  if (typeof password !== "string" || Buffer.byteLength(password, "utf8") > 512) return false;
  const match = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(storedHash ?? "");
  const salt = match ? Buffer.from(match[1], "hex") : Buffer.alloc(16);
  const expected = match ? Buffer.from(match[2], "hex") : Buffer.alloc(hashLength);
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected) && Boolean(match);
}
