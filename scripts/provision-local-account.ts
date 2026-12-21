// Opt-in local fixture activation or explicit password reset. Never use in production.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";

const fixtures = {
  lecturer: { id: "DEMO-LECTURER-USER", email: "lecturer@demo.invalid", role: "LECTURER" },
  admin: { id: "DEMO-ADMIN-USER", email: "admin@demo.invalid", role: "ADMIN" },
  student: { id: "DEMO-USER-STUDENT-001", email: "demo001@demo.invalid", role: "STUDENT" },
} as const;

async function main() {
  const role = process.argv[2];
  const option = process.argv[3];
  if ((option !== undefined && option !== "--reset") || process.argv.length > 4) {
    throw new Error("Use a role, optionally followed by --reset.");
  }
  const reset = option === "--reset";
  const expectedStatus = reset ? "ACTIVE" : "DISABLED";
  if (role !== "lecturer" && role !== "admin" && role !== "student") {
    throw new Error("Choose lecturer, admin or student.");
  }
  const url = process.env.DATABASE_URL;
  if (!url || process.env.SMS_ALLOW_LOCAL_ACCOUNT !== "1" || process.env.NODE_ENV === "production") {
    throw new Error("Local account activation requires DATABASE_URL, explicit permission and a non-production environment.");
  }
  const parsed = new URL(url);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)
    || !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
    || parsed.pathname !== "/sms_db"
    || (parsed.searchParams.get("schema") ?? "public") !== "public"
    || [...parsed.searchParams.keys()].some((name) => !["schema", "sslmode"].includes(name))) {
    throw new Error("Refused: activate fixtures only in local sms_db.");
  }
  const password = process.env.SMS_LOCAL_ACCOUNT_PASSWORD;
  if (!password) throw new Error("Provide a private password through SMS_LOCAL_ACCOUNT_PASSWORD.");
  const fixture = fixtures[role];
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const [database] = await db.$queryRaw<{ database: string }[]>`SELECT current_database() AS database`;
    if (database.database !== "sms_db") throw new Error("Unexpected database.");
    const account = await db.users.findUnique({
      where: { id: fixture.id }, select: { id: true, role: true, email: true, status: true, updatedAt: true,
        lecturer: { select: { id: true, status: true } }, student: { select: { id: true } } },
    });
    if (!account || account.email !== fixture.email || account.role !== fixture.role || account.status !== expectedStatus
      || (role === "lecturer" && (account.lecturer?.id !== "DEMO-LECTURER-001" || account.lecturer.status !== "ACTIVE"))
      || (role === "student" && account.student?.id !== "STUDENT-001")) {
      throw new Error("Expected fixture account or status not found; no changes made.");
    }
    const passwordHash = await hashPassword(password);
    const updated = await db.users.updateMany({
      where: { id: fixture.id, email: fixture.email, role: fixture.role, status: expectedStatus, updatedAt: account.updatedAt },
      data: { passwordHash, status: "ACTIVE" },
    });
    if (updated.count !== 1) throw new Error("Account changed; no activation performed.");
    console.log(`Local ${role} account ${reset ? "password reset" : "activated"}: ${fixture.email}`);
    console.log("Use your privately chosen password. No credential was printed or written to source files.");
  } finally { await db.$disconnect(); }
}
main().catch(() => {
  console.error("Local account operation failed. Check the documented local database, fixture status, role and password requirements.");
  process.exitCode = 1;
});
