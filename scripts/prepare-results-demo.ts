// Optional local tool only. Never imported by the application or the shared seed.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { summarizeOfferings } from "../src/lib/results/readiness";
import { createReadinessService } from "../src/lib/results/server/service";
import { adminId, buildDemo, demoCounts, demoSummaries, lecturerId, prefix, students, type DemoData } from "./results-demo-data";
import { checkExisting, demoMode, DemoError, localConnection } from "./results-demo-safety";

type Tx = Prisma.TransactionClient;

async function verifyTarget(tx: Tx, dryRun: boolean) {
  const [target] = await tx.$queryRaw<{ local: boolean; readonly: boolean }[]>`
    SELECT current_database() = 'sms_db' AND current_schema() = 'public'
      AND inet_server_addr() IN ('127.0.0.1', '::1') AS local,
      current_setting('transaction_read_only') = 'on' AS readonly`;
  if (!target?.local || target.readonly !== dryRun) throw new DemoError("Unexpected database identity or transaction mode.");

  const accounts = await tx.users.count({ where: { status: "ACTIVE", OR: [
    { id: adminId, role: "ADMIN", email: "admin@demo.invalid" },
    { id: "DEMO-LECTURER-USER", role: "LECTURER", email: "lecturer@demo.invalid", lecturer: { id: lecturerId, status: "ACTIVE" } },
    { id: students[0].userId, role: "STUDENT", email: "demo001@demo.invalid", student: { id: students[0].id } },
  ] } });
  const profiles = await tx.student.count({
    where: { OR: students, status: "ACTIVE", user: { role: "STUDENT" } },
  });
  const original = await tx.enrolments.count({ where: {
    studentId: students[0].id, courseId: { in: ["COURSE001", "COURSE002", "COURSE003"] },
    course: { semester: "2026-S2" },
  } });
  if (accounts !== 3 || profiles !== students.length || original !== 3) {
    throw new DemoError("Expected activated accounts, linked student profiles or original enrolments are missing. No changes made.");
  }
}

async function readExisting(tx: Tx, expected: DemoData): Promise<DemoData> {
  const owned = { id: { startsWith: prefix } };
  const courseId = { in: expected.courses.map((course) => course.id) };
  const enrolmentId = { in: expected.enrolments.map((entry) => entry.id) };
  const assessmentId = { in: expected.assessments.map((item) => item.id) };
  const courses = await tx.courses.findMany({ where: { OR: [
    owned, { code: { in: expected.courses.map((course) => course.code) } },
    ...expected.courses.map(({ name, semester, groupNumber }) => ({ name, semester, groupNumber })),
  ] } });
  const assignments = await tx.courseLecturers.findMany({ where: { OR: [owned, { courseId }] } });
  const enrolments = await tx.enrolments.findMany({ where: { OR: [owned, { courseId }] } });
  const assessments = await tx.assessments.findMany({ where: { OR: [owned, { courseId }] } });
  const marks = await tx.marks.findMany({ where: { OR: [owned, { enrolmentId }, { assessmentId }] } });
  const results = await tx.result.findMany({
    where: { OR: [owned, { enrolmentId }] },
    select: {
      id: true, enrolmentId: true, status: true, finalPercentage: true, grade: true, outcome: true,
      calculatedAt: true, publishedAt: true, publishedById: true, createdAt: true, updatedAt: true,
    },
  });
  return { courses, assignments, enrolments, assessments, marks, results };
}

async function insertDemo(tx: Tx, data: DemoData) {
  await tx.courses.createMany({ data: data.courses });
  await tx.courseLecturers.createMany({ data: data.assignments });
  await tx.enrolments.createMany({ data: data.enrolments });
  await tx.assessments.createMany({ data: data.assessments });
  await tx.marks.createMany({ data: data.marks });
  await tx.result.createMany({ data: data.results });
  if (checkExisting(data, await readExisting(tx, data)) !== "unchanged") {
    throw new DemoError("Fixture verification failed. Transaction rolled back.");
  }
}

async function main() {
  const mode = demoMode(process.argv.slice(2), process.env);
  const dryRun = mode === "--dry-run";
  const adapter = new PrismaPg(localConnection(process.env, dryRun));
  const db = new PrismaClient({ adapter });
  try {
    const expected = buildDemo();
    const summaries = demoSummaries(expected);
    if (summaries.map((item) => item.status).join() !== "PUBLISHED,PUBLISHED,READY,DRAFT,PUBLISHED") {
      throw new DemoError("Generated offerings failed readiness validation.");
    }
    const action = await db.$transaction(async (tx) => {
      if (dryRun) await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await verifyTarget(tx, dryRun);
      const decision = checkExisting(expected, await readExisting(tx, expected));
      if (mode === "--apply" && decision === "insert") await insertDemo(tx, expected);
      return decision;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 });

    if (dryRun) {
      console.log("DRY RUN | Verified local sms_db, public schema, read-only transaction and existing demo accounts.");
      const current = await createReadinessService(db).getDashboard(adminId);
      console.log("Current dashboard:", current.counts);
      if (action === "insert") {
        console.log("Proposed additions:", demoCounts(expected));
        console.log("Projected dashboard:", summarizeOfferings([...current.offerings, ...summaries]).counts);
        for (const item of summaries) {
          const entry = expected.enrolments.find((row) => row.courseId === item.id && row.studentId === students[0].id);
          const result = expected.results.find((row) => row.enrolmentId === entry?.id && row.status === "PUBLISHED");
          const detail = result ? ` | demo001: ${result.finalPercentage?.toFixed(2)}% ${result.grade} ${result.outcome}` : "";
          console.log(`${item.semester} | ${item.name} | ${item.status}${detail}`);
        }
      } else console.log("Complete demonstration already exists. No additions needed.");
      console.log("Dry run complete. No records changed.");
    } else if (action === "insert") {
      console.log("Local demonstration created and verified:", demoCounts(expected));
    } else console.log("Complete demonstration already exists. No records changed.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof DemoError ? error.message : "Results demo failed. Check local configuration, database availability and record conflicts.");
  process.exitCode = 1;
});
