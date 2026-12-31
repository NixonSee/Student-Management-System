import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { publishResults } from "../../src/lib/results/server/publication";
import { saveDrafts } from "../../src/lib/results/server/drafts";
import { createReadinessService } from "../../src/lib/results/server/service";

const testUrl = process.env.SMS_TEST_DATABASE_URL;

const skip = !testUrl && "Set SMS_TEST_DATABASE_URL to an isolated, migrated local sms_test database";

async function withTestOffering(run: (db: PrismaClient, courseId: string, ids: string[]) => Promise<void>) {
  assert.ok(URL.canParse(testUrl!), "Invalid test database configuration.");
  const url = new URL(testUrl!);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.ok(url.pathname === "/sms_test" && (url.searchParams.get("schema") ?? "public") === "public");
  assert.ok([...url.searchParams.keys()].every((key) => ["schema", "sslmode"].includes(key)));
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl! }) });
  const courseId = randomUUID();
  const ids = ["admin", "lecturer", "first", "second", "disabled", "late"].map((part) => courseId + "-" + part);
  const [admin, lecturer, first, second, disabled, late] = ids;
  const students = [first, second];
  const roles = ["ADMIN", "LECTURER", "STUDENT", "STUDENT", "ADMIN", "STUDENT"] as const;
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
    await db.student.createMany({ data: [...students, late].map((id) => ({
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

    await run(db, courseId, ids);
  } finally {
    try {
      if (verified) await db.$transaction([
        db.result.deleteMany({ where: { enrolmentId: { in: students }, enrolment: { courseId } } }),
        db.marks.deleteMany({ where: { assessmentId: courseId } }),
        db.assessments.deleteMany({ where: { courseId } }),
        db.enrolments.deleteMany({ where: { courseId } }),
        db.courses.deleteMany({ where: { id: courseId } }),
        db.student.deleteMany({ where: { id: { in: [...students, late] } } }),
        db.lecturers.deleteMany({ where: { id: lecturer } }),
        db.users.deleteMany({ where: { id: { in: ids } } }),
      ]);
    } finally {
      await db.$disconnect();
    }
  }
}

test("PostgreSQL draft generation race, stale review, rollback and guarded recalculation", { skip }, async () => {
  await withTestOffering(async (db, courseId, ids) => {
    const [admin, lecturer, first, second, disabled] = ids;
    const students = [first, second];
    const read = () => createReadinessService(db).getOffering(admin, courseId);
    const results = () => db.result.findMany({
      where: { enrolmentId: { in: students } }, orderBy: { enrolmentId: "asc" },
    });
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
  });
});

test("PostgreSQL locks parent rows, rolls back short publication and serializes competing actions", { skip }, async () => {
  await withTestOffering(async (db, courseId, ids) => {
    const [admin, lecturer, first, second, disabled, late] = ids;
    const students = [first, second];
    const read = () => createReadinessService(db).getOffering(admin, courseId);
    const results = () => db.result.findMany({
      where: { enrolmentId: { in: students } }, orderBy: { enrolmentId: "asc" },
    });
    await saveDrafts(db, admin, courseId, "generate", (await read()).version);
    const stale = await read();
    await db.result.update({ where: { enrolmentId: first }, data: { remarks: "Keep this" } });
    await assert.rejects(publishResults(db, admin, courseId, stale.version, true), /Refresh/);
    const { version } = await read();
    const before = await results();
    for (const denied of ["", first, lecturer, disabled]) {
      await assert.rejects(publishResults(db, denied, courseId, version, true), { code: "FORBIDDEN" });
    }

    // Before the guarded UPDATE, try two real FK inserts on separate transactions.
    // Then restrict the UPDATE to one draft to exercise the service's count check.
    let updated = 0;
    const partial = db.$extends({
      query: { result: { async updateMany({ args, query }) {
        for (const kind of ["assessment", "enrolment"]) {
          await assert.rejects(db.$transaction(async (tx) => {
            await tx.$executeRaw`SET LOCAL lock_timeout = '250ms'`;
            if (kind === "assessment") {
              await tx.assessments.create({ data: { courseId, name: "Late", type: "TEST", weight: 1, maxMark: 10 } });
            } else {
              await tx.enrolments.create({ data: { courseId, studentId: late, registeredById: admin } });
            }
          }), /lock timeout|55P03/i);
        }
        args.where = { ...args.where, enrolmentId: first };
        const batch = await query(args);
        updated = batch.count;
        return batch;
      } } },
    });
    await assert.rejects(publishResults(partial as unknown as PrismaClient, admin, courseId, version, true), /Refresh/);
    assert.equal(updated, 1);
    assert.deepEqual(await results(), before);

    const publish = () => publishResults(db, admin, courseId, version, true);
    const [a, b, recalculation] = await Promise.allSettled([
      publish(), publish(), saveDrafts(db, admin, courseId, "recalculate", version),
    ]);
    assert.equal([a, b].filter((attempt) => attempt.status === "fulfilled" && attempt.value === 2).length, 1);
    for (const attempt of [a, b, recalculation]) {
      if (attempt.status === "rejected") assert.match(attempt.reason.message, /locked/);
    }
    // Recalculation can finish first only as a no-op.
    if (recalculation.status === "fulfilled") assert.equal(recalculation.value.changed, 0);
    const after = await results();
    assert.ok(after[0].publishedAt);
    assert.deepEqual(after, before.map((row, i) => ({
      ...row, status: "PUBLISHED", publishedById: admin, publishedAt: after[0].publishedAt, updatedAt: after[i].updatedAt,
    })));
    const published = await read();
    assert.equal(published.summary.status, "PUBLISHED");
    assert.equal(published.publication?.publisher, "Administrator");
    for (const operation of ["generate", "recalculate"] as const) {
      await assert.rejects(saveDrafts(db, admin, courseId, operation, published.version), /locked/);
    }
    await assert.rejects(publish(), /locked/);
    assert.deepEqual(await results(), after);
  });
});
