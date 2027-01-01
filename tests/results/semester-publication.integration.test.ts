import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { gradePercentage } from "../../src/lib/results/grading";
import { publishSemester } from "../../src/lib/results/server/publication";
import { createReadinessService, ReadinessServiceError } from "../../src/lib/results/server/service";
import { connectTestDatabase, skip } from "./test-database";

const SEMESTER = "2031-S1";
const rejected = (code: ReadinessServiceError["code"]) => (error: unknown) =>
  error instanceof ReadinessServiceError && error.code === code;

// Temporary fixtures in the verified sms_test database only. They stand in for
// registration (students, module groups and enrolments) and lecturer marking.
async function withFixture(run: (f: Awaited<ReturnType<typeof build>>) => Promise<void>) {
  const db = await connectTestDatabase();
  const f = await build(db);
  try {
    await run(f);
  } finally {
    try {
      await f.cleanup();
    } finally {
      await db.$disconnect();
    }
  }
}

async function build(db: PrismaClient) {
  const prefix = "t9f-" + randomUUID();
  const id = (part: string) => `${prefix}-${part}`;
  const programme = "Programme " + prefix;
  const intake = "Intake " + prefix;
  const key = { programme, intake, semester: SEMESTER };
  const [admin, admin2, disabled, lecturer] = ["admin", "admin2", "disabled", "lecturer"].map(id);
  const users: string[] = [admin, admin2, disabled, lecturer];
  const students: string[] = [];
  const courses: string[] = [];
  await db.users.createMany({ data: users.map((user) => ({
    id: user, email: user + "@integration.invalid", passwordHash: "x".repeat(60),
    role: user === lecturer ? "LECTURER" : "ADMIN", status: user === disabled ? "DISABLED" : "ACTIVE",
  })) });
  await db.lecturers.create({ data: { id: lecturer, userId: lecturer, staffId: lecturer, firstName: "Test", lastName: "Lecturer" } });

  async function student(name: string, group = { programme, intake }) {
    const studentId = id("s-" + name);
    await db.users.create({ data: { id: studentId, email: studentId + "@integration.invalid", passwordHash: "x".repeat(60), role: "STUDENT" } });
    await db.student.create({ data: { id: studentId, userId: studentId, studentId, firstName: "Test", lastName: name,
      programme: group.programme, intake: group.intake, yearOfStudy: 1 } });
    users.push(studentId);
    students.push(studentId);
    return studentId;
  }

  // One module group: a released 100% examination, one mark per student, optional stored results.
  async function course(name: string, groupNumber: number, roster: [string, number][], stored?: "DRAFT" | "PUBLISHED") {
    const courseId = id("c-" + name + "-" + groupNumber);
    courses.push(courseId);
    await db.courses.create({ data: { id: courseId, code: id(name), name: "Module " + name, semester: SEMESTER, groupNumber } });
    const now = new Date();
    await db.assessments.create({ data: { id: courseId + "-exam", courseId, name: "Examination", type: "FINAL_EXAM", weight: 100,
      maxMark: 100, status: "RELEASED", submittedById: lecturer, submittedAt: now, releasedAt: now } });
    await db.enrolments.createMany({ data: roster.map(([studentId]) => ({
      id: courseId + "-" + studentId, courseId, studentId, registeredById: admin,
    })) });
    await db.marks.createMany({ data: roster.map(([studentId, score]) => ({
      id: courseId + "-" + studentId + "-mark", assessmentId: courseId + "-exam", enrolmentId: courseId + "-" + studentId, score,
    })) });
    if (stored) {
      const at = new Date();
      await db.result.createMany({ data: roster.map(([studentId, score]) => {
        const band = gradePercentage(score);
        assert.ok(band.ok);
        return stored === "DRAFT"
          // An outdated legacy draft: the wrong values, kept remarks.
          ? { enrolmentId: courseId + "-" + studentId, status: "DRAFT" as const, finalPercentage: 90, grade: "A+",
            outcome: "PASS" as const, calculatedAt: at, remarks: "Keep me" }
          : { enrolmentId: courseId + "-" + studentId, status: "PUBLISHED" as const, finalPercentage: score,
            grade: band.value.grade, outcome: band.value.outcome, calculatedAt: at, publishedAt: at, publishedById: admin2 };
      }) });
    }
    return courseId;
  }

  const results = () => db.result.findMany({ where: { enrolment: { courseId: { in: courses } } }, orderBy: { enrolmentId: "asc" } });
  const review = (who = admin, target = key) => createReadinessService(db).getCohortSemester(who, target);

  async function cleanup() {
    await db.$transaction([
      db.result.deleteMany({ where: { enrolment: { courseId: { in: courses } } } }),
      db.marks.deleteMany({ where: { enrolment: { courseId: { in: courses } } } }),
      db.assessments.deleteMany({ where: { courseId: { in: courses } } }),
      db.enrolments.deleteMany({ where: { courseId: { in: courses } } }),
      db.courses.deleteMany({ where: { id: { in: courses } } }),
      db.student.deleteMany({ where: { id: { in: students } } }),
      db.lecturers.deleteMany({ where: { id: lecturer } }),
      db.users.deleteMany({ where: { id: { in: users } } }),
    ]);
  }
  return { db, id, key, programme, intake, admin, admin2, disabled, lecturer, student, course, results, review, cleanup };
}

// A semester across two teaching groups, outdated legacy drafts and one historical publication.
async function standardSemester(f: Awaited<ReturnType<typeof build>>) {
  const [s1, s2, s3] = [await f.student("one"), await f.student("two"), await f.student("three")];
  const a1 = await f.course("A", 1, [[s1, 80], [s2, 64]]);
  const a2 = await f.course("A", 2, [[s3, 35]]);
  const b = await f.course("B", 1, [[s1, 71], [s2, 55], [s3, 49.99]], "DRAFT");
  const h = await f.course("H", 1, [[s1, 76], [s2, 45], [s3, 90]], "PUBLISHED");
  return { s1, s2, s3, a1, a2, b, h };
}

test("a semester publishes atomically: drafts replaced, missing results created, history untouched", { skip }, async () => {
  await withFixture(async (f) => {
    const { s1, a1, a2, b, h } = await standardSemester(f);
    const review = await f.review();
    assert.equal(review.status, "READY");
    assert.ok(review.publication.ok);
    assert.deepEqual(
      [review.publication.summary.studentsReceiving, review.publication.summary.results, review.publication.summary.create,
        review.publication.summary.replaceDrafts, review.publication.summary.preserved.results],
      [3, 6, 3, 3, 3]);
    const before = await f.results();
    const history = before.filter((row) => row.enrolmentId.startsWith(h));

    // Authorisation and request validation leave every record unchanged.
    for (const denied of ["", s1, f.lecturer, f.disabled]) {
      await assert.rejects(publishSemester(f.db, denied, f.key, review.version, true), rejected("FORBIDDEN"));
    }
    await assert.rejects(publishSemester(f.db, f.admin, f.key, review.version, false), rejected("INVALID"));
    await assert.rejects(publishSemester(f.db, f.admin, f.key, "not-a-version", true), rejected("CONFLICT"));
    await assert.rejects(publishSemester(f.db, f.admin, { ...f.key, intake: "missing" }, review.version, true), rejected("NOT_FOUND"));
    assert.deepEqual(await f.results(), before);

    const outcome = await publishSemester(f.db, f.admin, f.key, review.version, true);
    assert.deepEqual([outcome.results, outcome.students, outcome.moduleGroups], [6, 3, 3]);
    const after = await f.results();
    const fresh = after.filter((row) => !row.enrolmentId.startsWith(h));
    assert.equal(fresh.length, 6);
    const stamp = fresh[0].publishedAt?.getTime();
    for (const row of fresh) {
      assert.equal(row.status, "PUBLISHED");
      assert.equal(row.publishedById, f.admin);
      assert.equal(row.publishedAt?.getTime(), stamp);
      assert.equal(row.calculatedAt?.getTime(), stamp);
    }
    const value = (enrolmentId: string) => {
      const row = after.find((item) => item.enrolmentId === enrolmentId)!;
      return [row.finalPercentage?.toFixed(2), row.grade, row.outcome];
    };
    assert.deepEqual(value(a1 + "-" + s1), ["80.00", "A+", "PASS"]);
    assert.deepEqual(value(a2 + "-" + f.id("s-three")), ["35.00", "F+", "FAIL"]);
    // Drafts keep their identity and remarks; their outdated 90.00 A+ values are replaced.
    const drafts = before.filter((row) => row.enrolmentId.startsWith(b));
    for (const draft of drafts) {
      const row = after.find((item) => item.id === draft.id)!;
      assert.equal(row.remarks, "Keep me");
      assert.notEqual(row.finalPercentage?.toFixed(2), "90.00");
    }
    assert.deepEqual(value(b + "-" + f.id("s-three")), ["49.99", "D", "FAIL"]);
    // Historical published results are byte-identical, including timestamps and publisher.
    assert.deepEqual(after.filter((row) => row.enrolmentId.startsWith(h)), history);

    // Duplicate publication is refused and changes nothing.
    const published = await f.review();
    assert.equal(published.status, "PUBLISHED");
    assert.equal(published.publication.ok, false);
    await assert.rejects(publishSemester(f.db, f.admin, f.key, review.version, true), rejected("CONFLICT"));
    await assert.rejects(publishSemester(f.db, f.admin, f.key, published.version, true),
      (error: unknown) => rejected("INVALID")(error) && /already been published/.test((error as Error).message));
    assert.deepEqual(await f.results(), after);
  });
});

test("stale reviews are rejected and a failed write rolls everything back", { skip }, async () => {
  await withFixture(async (f) => {
    const { s3, a1 } = await standardSemester(f);
    const before = await f.results();
    const stale = await f.review();
    await f.db.marks.updateMany({ where: { enrolmentId: a1 + "-" + f.id("s-one") }, data: { score: 81 } });
    await assert.rejects(publishSemester(f.db, f.admin, f.key, stale.version, true), rejected("CONFLICT"));
    assert.deepEqual(await f.results(), before);

    // A roster change (a student moving intake) also invalidates the review.
    const current = await f.review();
    await f.db.student.update({ where: { id: s3 }, data: { intake: f.intake + " later" } });
    await assert.rejects(publishSemester(f.db, f.admin, f.key, current.version, true), rejected("CONFLICT"));
    await f.db.student.update({ where: { id: s3 }, data: { intake: f.intake } });
    assert.deepEqual(await f.results(), before);

    // Force the second draft replacement to violate the percentage CHECK: nothing may remain.
    const { version } = await f.review();
    let updates = 0;
    const failing = f.db.$extends({ query: { result: { updateMany({ args, query }) {
      if (++updates === 2) args.data = { ...args.data, finalPercentage: 101 };
      return query(args);
    } } } }) as unknown as PrismaClient;
    await assert.rejects(publishSemester(failing, f.admin, f.key, version, true));
    assert.equal(updates, 2);
    assert.deepEqual(await f.results(), before);
    assert.ok((await f.review()).publication.ok, "the semester can still be published after a rollback");
  });
});

test("concurrent administrators publish exactly once", { skip }, async () => {
  await withFixture(async (f) => {
    const { h } = await standardSemester(f);
    const { version } = await f.review();
    const attempts = await Promise.allSettled([
      publishSemester(f.db, f.admin, f.key, version, true), publishSemester(f.db, f.admin2, f.key, version, true),
    ]);
    const succeeded = attempts.filter((attempt) => attempt.status === "fulfilled");
    assert.equal(succeeded.length, 1);
    for (const attempt of attempts) {
      if (attempt.status === "rejected") {
        assert.ok(rejected("CONFLICT")(attempt.reason) || rejected("INVALID")(attempt.reason), String(attempt.reason));
      }
    }
    const fresh = (await f.results()).filter((row) => !row.enrolmentId.startsWith(h));
    assert.equal(fresh.length, 6);
    assert.ok(fresh.every((row) => row.status === "PUBLISHED"));
    assert.equal(new Set(fresh.map((row) => `${row.publishedById}|${row.publishedAt?.toISOString()}`)).size, 1);
  });
});

test("publication locks block mark, assessment and enrolment changes until it commits", { skip }, async () => {
  await withFixture(async (f) => {
    const { s1, a1 } = await standardSemester(f);
    const other = await f.course("N", 1, [[await f.student("four"), 60]]);
    const { version } = await f.review();
    const blocked: string[] = [];
    const probe = f.db.$extends({ query: { result: { async createMany({ args, query }) {
      const attempts: [string, (tx: Prisma.TransactionClient) => Promise<unknown>][] = [
        ["mark", (tx) => tx.marks.update({ where: { id: a1 + "-" + s1 + "-mark" }, data: { score: 1 } })],
        ["assessment", (tx) => tx.assessments.create({ data: { courseId: a1, name: "Late", type: "TEST", weight: 1, maxMark: 10 } })],
        ["enrolment", (tx) => tx.enrolments.create({ data: { courseId: other, studentId: s1, registeredById: f.admin } })],
      ];
      for (const [name, attempt] of attempts) {
        await assert.rejects(f.db.$transaction(async (tx) => {
          await tx.$executeRaw`SET LOCAL lock_timeout = '250ms'`;
          await attempt(tx);
        }), /lock timeout|55P03/i, name);
        blocked.push(name);
      }
      return query(args);
    } } } }) as unknown as PrismaClient;
    await publishSemester(probe, f.admin, f.key, version, true);
    assert.deepEqual(blocked, ["mark", "assessment", "enrolment"]);
    const mark = await f.db.marks.findUniqueOrThrow({ where: { id: a1 + "-" + s1 + "-mark" } });
    assert.equal(mark.score?.toString(), "80");
    assert.equal(await f.db.enrolments.count({ where: { courseId: other, studentId: s1 } }), 0);
  });
});

test("mixed-intake and mixed-programme groups publish nothing for any affected cohort", { skip }, async () => {
  await withFixture(async (f) => {
    const [s1, s2] = [await f.student("one"), await f.student("two")];
    const otherIntake = { programme: f.programme, intake: f.intake + " B" };
    const otherProgramme = { programme: f.programme + " B", intake: f.intake };
    const x1 = await f.student("x1", otherIntake);
    const y1 = await f.student("y1", otherProgramme);
    const z1 = await f.student("z1", { programme: f.programme + " C", intake: f.intake + " C" });
    await f.course("MIXI", 1, [[s1, 70], [x1, 70]]);
    await f.course("MIXP", 1, [[s2, 70], [y1, 70]]);
    await f.course("CLEAN", 1, [[z1, 70]]);

    for (const key of [f.key, { ...otherIntake, semester: SEMESTER }, { ...otherProgramme, semester: SEMESTER }]) {
      const review = await f.review(f.admin, key);
      assert.equal(review.status, "BLOCKED");
      assert.equal(review.publication.ok, false);
      assert.ok(!review.publication.ok && /Registration corrections are required/.test(review.publication.reason));
      await assert.rejects(publishSemester(f.db, f.admin, key, review.version, true),
        (error: unknown) => rejected("INVALID")(error) && /Registration corrections are required/.test((error as Error).message));
    }
    assert.equal((await f.results()).length, 0, "no result may be written while registration is mixed");

    // An unrelated clean cohort in the same semester publishes without touching the mixed groups.
    const cleanKey = { programme: f.programme + " C", intake: f.intake + " C", semester: SEMESTER };
    const clean = await f.review(f.admin, cleanKey);
    assert.deepEqual(await publishSemester(f.db, f.admin, cleanKey, clean.version, true).then((result) => result.results), 1);
    const rows = await f.results();
    assert.deepEqual(rows.map((row) => row.enrolmentId), [f.id("c-CLEAN-1") + "-" + z1]);
  });
});
