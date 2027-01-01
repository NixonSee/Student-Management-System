import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { extractText } from "unpdf";
import type { PrismaClient } from "../../src/generated/prisma/client";
import { gradePercentage } from "../../src/lib/results/grading";
import { publishSemester } from "../../src/lib/results/server/publication";
import { createReadinessService } from "../../src/lib/results/server/service";
import { readStudentRecord, studentResults } from "../../src/lib/results/server/student";
import { downloadTranscript } from "../../src/lib/results/server/transcript";
import { connectTestDatabase, skip } from "./test-database";

// Temporary rows in the verified sms_test database only: registration and marking are
// simulated, then the administrator publishes through the real semester publication.
async function build(db: PrismaClient) {
  const prefix = "t9g-" + randomUUID();
  const id = (part: string) => `${prefix}-${part}`;
  const programme = "Programme " + prefix;
  const intake = "Intake " + prefix;
  const [admin, lecturer] = [id("admin"), id("lecturer")];
  const users = [admin, lecturer];
  const students: string[] = [];
  const courses: string[] = [];
  await db.users.createMany({ data: users.map((user) => ({
    id: user, email: user + "@integration.invalid", passwordHash: "x".repeat(60), role: user === admin ? "ADMIN" : "LECTURER",
  })) });
  await db.lecturers.create({ data: { id: lecturer, userId: lecturer, staffId: lecturer, firstName: "Test", lastName: "Lecturer" } });

  async function student(name: string) {
    const userId = id("s-" + name);
    await db.users.create({ data: { id: userId, email: userId + "@integration.invalid", passwordHash: "x".repeat(60), role: "STUDENT" } });
    await db.student.create({ data: { id: userId, userId, studentId: userId, firstName: "Test", lastName: name,
      programme, intake, yearOfStudy: 1 } });
    users.push(userId);
    students.push(userId);
    return userId;
  }

  async function course(name: string, semester: string, roster: [string, number][], stored?: "PUBLISHED") {
    const courseId = id("c-" + name);
    courses.push(courseId);
    await db.courses.create({ data: { id: courseId, code: id(name), name: "Module " + name, semester, groupNumber: 1 } });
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
        return { enrolmentId: courseId + "-" + studentId, status: "PUBLISHED" as const, finalPercentage: score,
          grade: band.value.grade, outcome: band.value.outcome, calculatedAt: at, publishedAt: at, publishedById: admin };
      }) });
    }
  }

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
  return { programme, intake, admin, student, course, cleanup };
}

async function pdfText(response: Response) {
  assert.equal(response.status, 200);
  const { text } = await extractText(new Uint8Array(await response.arrayBuffer()), { mergePages: true });
  return text.replace(/\s+/g, " ");
}

test("administrator publication becomes visible to the student and unlocks that year's transcript", { skip }, async () => {
  const db = await connectTestDatabase();
  const f = await build(db);
  try {
    const [one, two] = [await f.student("one"), await f.student("two")];
    const actor = { id: one, role: "STUDENT" } as const;
    // 2030-S2 is historically partially published; 2031-S1 is ready; 2031-S2 stays unpublished.
    await f.course("H", "2030-S2", [[one, 76], [two, 90]], "PUBLISHED");
    await f.course("K", "2030-S2", [[one, 62]]);
    await f.course("A", "2031-S1", [[one, 80], [two, 45]]);
    await f.course("B", "2031-S1", [[one, 39.5], [two, 71]]);
    await f.course("C", "2031-S2", [[one, 55]]);

    const before = studentResults((await readStudentRecord(db, actor, "page"))!);
    assert.deepEqual([before.options, before.selected], [["2031", "2030"], "2031"]);
    assert.deepEqual(before.counts, { enrolled: 3, published: 0, passed: 0, failed: 0, pending: 3 });
    assert.doesNotMatch(JSON.stringify(before), /80\.00|39\.50|55\.00/);
    assert.equal((await downloadTranscript(db, actor, "2031")).status, 409);

    const key = { programme: f.programme, intake: f.intake, semester: "2031-S1" };
    const review = await createReadinessService(db).getCohortSemester(f.admin, key);
    assert.ok(review.publication.ok);
    const outcome = await publishSemester(db, f.admin, key, review.version, true);
    assert.deepEqual([outcome.students, outcome.moduleGroups, outcome.results], [2, 2, 4]);

    const after = studentResults((await readStudentRecord(db, actor, "page"))!);
    assert.deepEqual(after.groups.map((g) => [g.title, g.semester]), [["Semester 1", "2031-S1"], ["Semester 2", "2031-S2"]]);
    assert.deepEqual(after.groups[0].modules.map((m) => [m.result?.percentage, m.result?.grade, m.result?.outcome]),
      [["80.00", "A+", "PASS"], ["39.50", "F+", "FAIL"]]);
    assert.ok(after.groups[0].modules.every((m) => m.result?.breakdown?.length === 1));
    assert.equal(after.groups[1].modules[0].result, null);
    assert.deepEqual(after.transcript, { year: 2031, included: ["2031-S1"], excluded: ["2031-S2"], canDownload: true });

    // Historical partial publication stays visible and never qualifies.
    const history = studentResults((await readStudentRecord(db, actor, "page"))!, "2030");
    assert.deepEqual(history.groups[0].modules.map((m) => m.result?.grade ?? null), ["A", null]);
    assert.equal(history.transcript.canDownload, false);
    assert.equal((await downloadTranscript(db, actor, "2030")).status, 409);

    const text = await pdfText(await downloadTranscript(db, actor, "2031"));
    assert.match(text, /Academic year 2031.*2031-S1.*Module A.*A\+ 4\.00.*Module B.*F\+ 1\.30/);
    assert.doesNotMatch(text, /2031-S2|2030-S2|Module [CHK] |Test two|Academic year 2030/);

    // The classmate sees only their own published results.
    const classmate = studentResults((await readStudentRecord(db, { id: two, role: "STUDENT" }, "page"))!, "2031");
    assert.deepEqual(classmate.groups[0].modules.map((m) => m.result?.percentage), ["45.00", "71.00"]);

    // Graduation keeps access; suspension or a disabled account removes it on the next request.
    await db.student.update({ where: { id: one }, data: { status: "GRADUATED" } });
    assert.equal((await downloadTranscript(db, actor, "2031")).status, 200);
    await db.users.update({ where: { id: one }, data: { status: "DISABLED" } });
    assert.equal((await downloadTranscript(db, actor, "2031")).status, 403);
    await db.users.update({ where: { id: one }, data: { status: "ACTIVE" } });
    await db.student.update({ where: { id: one }, data: { status: "SUSPENDED" } });
    assert.equal((await downloadTranscript(db, actor, "2031")).status, 403);
    assert.equal(await readStudentRecord(db, actor, "page"), null);
  } finally {
    try {
      await f.cleanup();
    } finally {
      await db.$disconnect();
    }
  }
});
