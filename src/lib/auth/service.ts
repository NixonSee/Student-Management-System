// Internal server service; never expose password hashes, tokens or arbitrary user lookups to clients.
import type { PrismaClient, Prisma } from "../../generated/prisma/client";
import { verifyPassword } from "./password";
import { issueSession, sessionMatchesAccount, verifySession } from "./session-token";
import type { UserRole } from "./roles";

const accountSelect = {
  id: true, email: true, role: true, status: true, passwordHash: true, updatedAt: true,
  lecturer: { select: { firstName: true, lastName: true, status: true } },
  student: { select: { firstName: true, lastName: true } },
} satisfies Prisma.UsersSelect;

type Account = Prisma.UsersGetPayload<{ select: typeof accountSelect }>;
export type SessionUser = { id: string; role: UserRole; name: string; email: string };

function sessionUser(account: Account): SessionUser | null {
  if (account.status !== "ACTIVE") return null;
  const profile = account.role === "LECTURER" ? account.lecturer : account.role === "STUDENT" ? account.student : null;
  if (account.role === "LECTURER" && account.lecturer?.status !== "ACTIVE") return null;
  if (account.role === "STUDENT" && !account.student) return null;
  return { id: account.id, role: account.role, email: account.email,
    name: profile ? [profile.firstName, profile.lastName].join(" ") : "Administrator" };
}

export function normalizeEmail(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function createAuthService(db: PrismaClient, key: Buffer) {
  async function authenticate(email: string, password: string): Promise<{ user: SessionUser; token: string } | null> {
    const normalized = normalizeEmail(email);
    if (!normalized || typeof password !== "string" || !password || Buffer.byteLength(password, "utf8") > 512) return null;
    const account = await db.users.findUnique({ where: { email: normalized }, select: accountSelect });
    const valid = await verifyPassword(password, account?.passwordHash);
    if (!account || !valid) return null;
    const user = sessionUser(account);
    if (!user) return null;
    return { user, token: issueSession(account, key) };
  }

  async function readSession(token: string): Promise<SessionUser | null> {
    const payload = verifySession(token, key);
    if (!payload) return null;
    const account = await db.users.findUnique({ where: { id: payload.sub }, select: accountSelect });
    if (!account || !sessionMatchesAccount(payload, account, key)) return null;
    return sessionUser(account);
  }

  return { authenticate, readSession };
}
