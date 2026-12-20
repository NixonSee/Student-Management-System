// Local integration fixtures only. Run using Prisma's configured db seed command.
// Do not use this script on shared, staging or production databases.
import "dotenv/config";
import { randomBytes, scryptSync } from "node:crypto";
import { Client } from "pg";
import {
  courses,
  demoLecturerId,
  initialAssessments,
  initialMarks,
  roster,
} from "../src/lib/lecturer/mock-data";

const adminId = "DEMO-ADMIN-USER";
const lecturerUserId = "DEMO-LECTURER-USER";
const demoCreatedAt = "2026-11-01T00:00:00.000Z";

function demoDatabaseUrl(): string {
  const connection = process.env.DATABASE_URL;
  if (!connection) throw new Error("DATABASE_URL is missing. Configure a local sms_db database privately.");
  const url = new URL(connection);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol)
    || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    || url.pathname !== "/sms_db"
    || (url.searchParams.get("schema") ?? "public") !== "public"
    || process.env.SMS_ALLOW_DEV_SEED !== "1"
    || process.env.NODE_ENV === "production"
  ) {
    throw new Error("Seed refused: use local sms_db, public schema and SMS_ALLOW_DEV_SEED=1 (never production).");
  }
  // Reject connection-routing overrides in the URL; allow only harmless schema/SSL settings.
  for (const key of url.searchParams.keys()) {
    if (!["schema", "sslmode"].includes(key)) throw new Error("Seed refused: unexpected database URL parameter.");
  }
  return connection;
}

// Every fixture account is disabled and uses a different unguessable password hash.
// An authentication module must explicitly provision real demo credentials later.
function disabledAccountHash(): string {
  const salt = randomBytes(16).toString("hex");
  const digest = scryptSync(randomBytes(32), salt, 64).toString("hex");
  return `scrypt$${salt}$${digest}`;
}

async function main() {
  const client = new Client({ connectionString: demoDatabaseUrl(), options: "-c search_path=public" });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(20261219)");
    const database = await client.query<{ database: string }>("SELECT current_database() AS database");
    if (database.rows[0]?.database !== "sms_db") throw new Error("Seed refused: database name does not match.");

    async function insertUser(id: string, email: string, role: string) {
      await client.query(
        'INSERT INTO "Users" ("id","email","passwordHash","role","status","createdAt","updatedAt") VALUES ($1,$2,$3,$4,\'DISABLED\',$5,$5) ON CONFLICT ("id") DO NOTHING',
        [id, email, disabledAccountHash(), role, demoCreatedAt],
      );
      const check = await client.query('SELECT 1 FROM "Users" WHERE "id"=$1 AND "email"=$2 AND "role"=$3 AND "status"=\'DISABLED\'', [id, email, role]);
      if (check.rowCount !== 1) throw new Error("Existing user conflicts with disabled demo account.");
    }

    await insertUser(adminId, "admin@demo.invalid", "ADMIN");
    await insertUser(lecturerUserId, "lecturer@demo.invalid", "LECTURER");

    await client.query(
      'INSERT INTO "Lecturers" ("id","userId","staffId","firstName","lastName","department","createdAt","updatedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$7) ON CONFLICT ("id") DO NOTHING',
      [demoLecturerId, lecturerUserId, "DEMO-STF001", "Demo", "Lecturer", "Computing", demoCreatedAt],
    );

    const students = new Map(roster.map((entry) => [entry.studentId, entry]));
    for (const entry of students.values()) {
      const userId = `DEMO-USER-${entry.studentId}`;
      await insertUser(userId, `${entry.studentNumber.toLowerCase()}@demo.invalid`, "STUDENT");
      await client.query(
        'INSERT INTO "Student" ("id","userId","studentId","firstName","lastName","programme","intake","yearOfStudy","createdAt","updatedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9) ON CONFLICT ("id") DO NOTHING',
        [entry.studentId, userId, entry.studentNumber, "Demo", entry.studentName.replace(/^Demo /, ""), "Demo Software Engineering", "DEMO-2026", 2, demoCreatedAt],
      );
    }

    for (const course of courses) {
      await client.query(
        'INSERT INTO "Courses" ("id","code","name","semester","groupNumber") VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("id") DO NOTHING',
        [course.id, course.code, course.name, course.semester, course.groupNumber],
      );
      const check = await client.query(
        'SELECT 1 FROM "Courses" WHERE "id"=$1 AND "code"=$2 AND "semester"=$3 AND "groupNumber"=$4',
        [course.id, course.code, course.semester, course.groupNumber],
      );
      if (check.rowCount !== 1) throw new Error("Existing course conflicts with demo offering.");
      await client.query(
        'INSERT INTO "CourseLecturers" ("id","courseId","lecturerId","assignedAt") VALUES ($1,$2,$3,$4) ON CONFLICT ("courseId","lecturerId") DO NOTHING',
        [`DEMO-CLA-${course.id}`, course.id, demoLecturerId, demoCreatedAt],
      );
    }

    for (const entry of roster) {
      await client.query(
        'INSERT INTO "Enrolments" ("id","studentId","courseId","registeredById","registeredAt") VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("id") DO NOTHING',
        [entry.enrolmentId, entry.studentId, entry.courseId, adminId, demoCreatedAt],
      );
      const check = await client.query(
        'SELECT 1 FROM "Enrolments" WHERE "id"=$1 AND "studentId"=$2 AND "courseId"=$3',
        [entry.enrolmentId, entry.studentId, entry.courseId],
      );
      if (check.rowCount !== 1) throw new Error("Existing enrolment conflicts with demo roster.");
    }

    for (const assessment of initialAssessments) {
      await client.query(
        'INSERT INTO "Assessments" ("id","courseId","name","type","maxMark","weight","status","createdAt","updatedAt","submittedAt","releasedAt","submittedById") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT ("id") DO NOTHING',
        [assessment.id, assessment.courseId, assessment.name, assessment.type, assessment.maxMark, assessment.weight,
          assessment.status, demoCreatedAt, assessment.releasedAt ?? assessment.submittedAt ?? demoCreatedAt,
          assessment.submittedAt ?? null, assessment.releasedAt ?? null, assessment.submittedById ?? null],
      );
    }

    for (const mark of initialMarks) {
      // Existing marks are never overwritten. Only populate untouched seed assessments.
      const result = await client.query(
        'INSERT INTO "Marks" ("id","assessmentId","enrolmentId","score","updatedAt") SELECT $1,a."id",e."id",$4,$5 FROM "Assessments" a JOIN "Enrolments" e ON e."courseId"=a."courseId" WHERE a."id"=$2 AND e."id"=$3 AND $4::numeric BETWEEN 0 AND a."maxMark" AND a."status"=$6 ON CONFLICT ("assessmentId","enrolmentId") DO NOTHING',
        [mark.id, mark.assessmentId, mark.enrolmentId, mark.score, mark.updatedAt, initialAssessments.find((a) => a.id === mark.assessmentId)!.status],
      );
      if (result.rowCount !== 1) {
        const existing = await client.query('SELECT 1 FROM "Marks" WHERE "assessmentId"=$1 AND "enrolmentId"=$2', [mark.assessmentId, mark.enrolmentId]);
        if (existing.rowCount !== 1) throw new Error("Demo mark conflicts with assessment or enrolment. No changes saved.");
      }
    }

    await client.query("COMMIT");
    console.log("Local demonstration data ready (34 students, 3 offerings, 96 enrolments, 5 assessments, 60 initial marks).");
    console.log("No final results or usable login credentials were created.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  // Avoid printing connection credentials or SQL values from driver error objects.
  console.error(error instanceof Error ? error.message : "Local database seed failed.");
  process.exitCode = 1;
});

