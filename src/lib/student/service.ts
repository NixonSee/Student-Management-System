import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { acceptablePassword, hashPassword } from "../auth/password";
import { normalizeEmail } from "../auth/service";
import { createInvitation, validInvitation } from "./invitation";
import { validateStudent } from "./validation";

// Actor IDs come from the verified server session, never the submitted form.
export function createStudentService(db: PrismaClient) {
  async function requireAdmin(actorId: string) {
    const admin = await db.users.findUnique({
      where: { id: actorId, role: "ADMIN", status: "ACTIVE" },
      select: { id: true },
    });
    if (!admin) throw new Error("An active administrator is required.");
  }

  async function saveRecord(actorId: string, form: FormData) {
    await requireAdmin(actorId);
    const result = validateStudent(form);
    if (!result.ok) return result;
    const { values, profile, email } = result;
    const fail = (error: string) => ({ ok: false as const, values, error });
    let saved;
    try {
      // A new student has an academic record before they have sign-in credentials.
      const passwordHash = await hashPassword(randomBytes(32).toString("hex"));
      saved = await db.student.create({
        data: { ...profile, user: { create: { email, passwordHash, role: "STUDENT", status: "DISABLED" } } },
        select: { id: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") return fail("That student ID or university email is already in use.");
      }
      return fail("Could not save this student. Check the connection and try again.");
    }
    return { ok: true as const, id: saved.id };
  }

  async function issueCode(actorId: string, profileId: string, email: string) {
    await requireAdmin(actorId);
    if (typeof profileId !== "string" || !profileId || typeof email !== "string" || !email) return null;
    const { code, credential } = createInvitation(email);
    const { count } = await db.users.updateMany({
      where: { email, role: "STUDENT", status: "DISABLED", student: { id: profileId, status: "ACTIVE" } },
      data: { passwordHash: credential },
    });
    return count === 1 ? code : null;
  }

  async function activate(rawEmail: string, code: string, password: string) {
    const email = normalizeEmail(rawEmail);
    if (!email || !acceptablePassword(password) || code === password) return false;
    const eligible = { email, role: "STUDENT", status: "DISABLED", student: { status: "ACTIVE" } } as const;
    const account = await db.users.findUnique({
      where: eligible, select: { id: true, passwordHash: true },
    });
    if (!account || !validInvitation(email, code, account.passwordHash)) return false;
    const passwordHash = await hashPassword(password);
    // Only the first redemption of the current, unexpired code can enable this login.
    if (!validInvitation(email, code, account.passwordHash)) return false;
    const { count } = await db.users.updateMany({
      where: { ...eligible, id: account.id, passwordHash: account.passwordHash },
      data: { status: "ACTIVE", passwordHash },
    });
    return count === 1;
  }

  return { saveRecord, issueCode, activate };
}
