import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { saveDrafts } from "../../src/lib/results/server/drafts";
import { createReadinessService } from "../../src/lib/results/server/service";

const testUrl = process.env.SMS_TEST_DATABASE_URL;

test("PostgreSQL draft generation race, stale review, rollback and guarded recalculation", {
  skip: !testUrl && "Set SMS_TEST_DATABASE_URL to an isolated, migrated local sms_test database",
}, async () => {
  assert.ok(URL.canParse(testUrl!), "Invalid test database configuration.");
  const url = new URL(testUrl!);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.ok(url.pathname === "/sms_test" && (url.searchParams.get("schema") ?? "public") === "public");
  assert.ok([...url.searchParams.keys()].every((key) => ["schema", "sslmode"].includes(key)));
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl! }) });
  const courseId = randomUUID();
  const ids = ["admin", "lecturer", "first", "second", "disabled"].map((part) => courseId + "-" + part);
  const [admin, lecturer, first, second, disabled] = ids;
  const students = [first, second];
  const roles = ["ADMIN", "LECTURER", "STUDENT", "STUDENT", "ADMIN"] as const;
  const read = () => createReadinessService(db).getOffering(admin, courseId);
  const results = () => db.result.findMany({
    where: { enrolmentId: { in: students } }, orderBy: { enrolmentId: "asc" },
  });
  let verified = false;
  try {
    const [target] = await db.$queryRaw<{ db: string; schema: string }[]>`SELECT current_database() AS db, current_schema() AS schema`;
    assert.ok(target.db === "sms_test" && target.schema === "public");
    verified = true;
    await db.users.createMany({ data: ids.map((id, i) => ({
      id, role: roles[i], status: id === disabled ? "DISABLED" : "ACTIVE",
      email: id + "@integration.invalid", passwordHash: randomBytes(32).toString("hex"),
    })) });
    await db.lecturers.create({ data: {
      id: lecturer, userId: lecturer, staffId: lecturer, firstName: "Test", lastName: "Lecturer",
    } });
    await db.student.createMany({ data: students.map((id) => ({
      id, userId: id, studentId: id, firstName: "Test", lastName: "Student",
      programme: "Testing", intake: "TEST", yearOfStudy: 1,
    })) });
    await db.courses.create({ data: {
      id: courseId, code: courseId, name: "Draft test", semester: "TEST", groupNumber: 1,
    } });
    await db.enrolments.createMany({ data: students.map((id) => ({
      id, courseId, studentId: id, registeredById: admin,
    })) });
    const now = new Date();
    await db.assessments.create({ data: {
      id: courseId, courseId, name: "Quiz", type: "QUIZ", weight: 100, maxMark: 20,
      status: "RELEASED", submittedById: lecturer, submittedAt: now, releasedAt: now,
    } });
    await db.marks.createMany({ data: students.map((enrolmentId, i) => ({
      assessmentId: courseId, enrolmentId, score: i * 15,
    })) });

    const ready = await read();
    for (const denied of ["", first, lecturer, disabled]) {
      await assert.rejects(saveDrafts(db, denied, courseId, "generate", ready.version), { code: "FORBIDDEN" });
    }
    const generate = () => saveDrafts(db, admin, courseId, "generate", ready.version);
    const attempts = await Promise.allSettled([generate(), generate()]);
    assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
    const initial = await results();
    assert.deepEqual(initial.map((row) => [row.finalPercentage?.toFixed(2), row.grade, row.outcome]),
      [["0.00", "F-", "FAIL"], ["75.00", "A", "PASS"]]);
    const current = await read();
    assert.deepEqual(await saveDrafts(db, admin, courseId, "recalculate", current.version), { total: 2, changed: 0 });
    assert.deepEqual(await results(), initial);

    await db.result.updateMany({ where: { enrolmentId: { in: students }, status: "DRAFT" },
      data: { grade: null, remarks: "Preserve me" } });
    await assert.rejects(saveDrafts(db, admin, courseId, "recalculate", current.version), /changed/);
    const broken = await results();
    const { version } = await read();
    let writes = 0;
    // Force the second real UPDATE to violate the migration's percentage CHECK.
    const failSecond = db.$extends({
      query: { result: { updateMany({ args, query }) {
        if (++writes === 2) args.data.finalPercentage = 101;
        return query(args);
      } } },
    });
    await assert.rejects(saveDrafts(failSecond as unknown as PrismaClient, admin, courseId, "recalculate", version));
    assert.equal(writes, 2);
    assert.deepEqual(await results(), broken);
    assert.deepEqual(await saveDrafts(db, admin, courseId, "recalculate", version), { total: 2, changed: 2 });
    const repaired = await results();
    assert.deepEqual(repaired.map((row) => row.id), initial.map((row) => row.id));
    assert.deepEqual(repaired.map((row) => row.grade), ["F-", "A"]);
    assert.ok(repaired.every((row) => row.status === "DRAFT" && row.remarks === "Preserve me"
      && row.calculatedAt && !row.publishedById && !row.publishedAt));
    assert.equal((await read()).summary.status, "DRAFT");
  } finally {
    try {
      if (verified) await db.$transaction([
        db.result.deleteMany({ where: { enrolmentId: { in: students }, status: "DRAFT" } }),
        db.marks.deleteMany({ where: { assessmentId: courseId } }),
        db.assessments.deleteMany({ where: { id: courseId } }),
        db.enrolments.deleteMany({ where: { id: { in: students } } }),
        db.courses.deleteMany({ where: { id: courseId } }),
        db.student.deleteMany({ where: { id: { in: students } } }),
        db.lecturers.deleteMany({ where: { id: lecturer } }),
        db.users.deleteMany({ where: { id: { in: ids } } }),
      ]);
    } finally {
      await db.$disconnect();
    }
  }
});
