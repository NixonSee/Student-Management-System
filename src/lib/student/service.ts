import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { acceptablePassword, hashPassword } from "../auth/password";
import { normalizeEmail } from "../auth/service";
import { contactError, readContact } from "./contact";
import { createInvitation, validInvitation } from "./invitation";
import { validateStudent } from "./validation";

export type StudentVersion = { id: string; updatedAt: string };

// Actor IDs come from the verified server session, never the submitted form.
export function createStudentService(db: PrismaClient) {
  async function requireAdmin(actorId: string) {
    const admin = await db.users.findUnique({
      where: { id: actorId, role: "ADMIN", status: "ACTIVE" },
      select: { id: true },
    });
    if (!admin) throw new Error("An active administrator is required.");
  }

  async function saveRecord(actorId: string, record: StudentVersion | null, form: FormData) {
    await requireAdmin(actorId);
    const result = validateStudent(form, record !== null);
    if (!result.ok) return result;
    const { values, profile, email } = result;
    const fail = (error: string) => ({ ok: false as const, values, error });
    let saved;
    try {
      if (record) {
        const current = await db.student.findUnique({
          where: { id: record.id, user: { role: "STUDENT" } },
          select: { user: { select: { email: true } } },
        });
        if (!current) return fail("This student is no longer available.");
        // Writing to Users invalidates an existing login, even if the email is unchanged.
        saved = await db.student.update({
          where: {
            id: record.id, updatedAt: new Date(record.updatedAt),
            user: { role: "STUDENT", email: current.user.email },
          },
          data: {
            ...profile,
            user: current.user.email === email ? undefined : {
              update: { data: { email }, where: { role: "STUDENT", email: current.user.email } },
            },
          },
          select: { id: true },
        });
      } else {
        // A new student has an academic record before they have sign-in credentials.
        const passwordHash = await hashPassword(randomBytes(32).toString("hex"));
        saved = await db.student.create({
          data: { ...profile, user: { create: { email, passwordHash, role: "STUDENT", status: "DISABLED" } } },
          select: { id: true },
        });
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") return fail("That student ID or university email is already in use.");
        if (error.code === "P2025") return fail("This record has changed. Reload the profile before editing again.");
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

  function ownProfile(actorId: string) {
    return db.student.findUnique({
      where: { userId: actorId, user: { role: "STUDENT", status: "ACTIVE" } },
    });
  }

  async function saveContact(actorId: string, updatedAt: string, form: FormData) {
    const values = readContact(form);
    const error = contactError(values);
    if (error) return { ...values, error };
    const { count } = await db.student.updateMany({
      where: { userId: actorId, updatedAt: new Date(updatedAt), user: { role: "STUDENT", status: "ACTIVE" } },
      data: { phoneNumber: values.phoneNumber || null, address: values.address || null },
    });
    return { ...values, error: count ? "" : "Your profile changed. Cancel and reopen the form to see the latest details." };
  }

  return { saveRecord, issueCode, activate, ownProfile, saveContact };
}
