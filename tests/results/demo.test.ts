import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "../../src/generated/prisma/client";
import { calculateResult } from "../../src/lib/results/result-calculation";
import { summarizeOfferings } from "../../src/lib/results/readiness";
import { adminId, buildDemo, demoCounts, demoSummaries, lecturerId, students, type DemoData } from "../../scripts/results-demo-data";
import { checkExisting, demoMode, DemoError, localConnection } from "../../scripts/results-demo-safety";

const local = { NODE_ENV: "development", DATABASE_URL: "postgresql://localhost:5432/sms_db?schema=public" } as const;

test("five deterministic offerings have unique IDs and the expected counts", () => {
  const data = buildDemo();
  assert.deepEqual(data, buildDemo());
  assert.deepEqual(demoCounts(data), {
    offerings: 5, lecturerAssignments: 5, enrolments: 50, assessments: 15, marks: 150, drafts: 10, published: 30,
  });
  for (const rows of Object.values(data)) {
    assert.equal(new Set(rows.map((row: { id: string }) => row.id)).size, rows.length);
  }
  assert.equal(new Set(data.courses.map((course) => course.code)).size, 5);
});

test("each group has one existing lecturer, ten shared students and three complete released assessments", () => {
  const data = buildDemo();
  for (const course of data.courses) {
    assert.equal(course.groupNumber, 1);
    const assignments = data.assignments.filter((row) => row.courseId === course.id);
    assert.deepEqual(assignments.map((row) => row.lecturerId), [lecturerId]);
    const roster = data.enrolments.filter((row) => row.courseId === course.id);
    assert.deepEqual(roster.map((row) => row.studentId), students.map((student) => student.id));
    assert.ok(roster.every((row) => row.registeredById === adminId));
    const items = data.assessments.filter((row) => row.courseId === course.id);
    assert.deepEqual(items.map((item) => [item.type, item.maxMark.toNumber(), item.weight.toNumber()]), [
      ["ASSIGNMENT", 100, 30], ["QUIZ", 20, 20], ["FINAL_EXAM", 100, 50],
    ]);
    for (const item of items) {
      assert.equal(item.status, "RELEASED");
      assert.equal(item.submittedById, lecturerId);
      assert.ok(item.submittedAt && item.releasedAt && item.createdAt < item.submittedAt && item.submittedAt < item.releasedAt);
      const marks = data.marks.filter((mark) => mark.assessmentId === item.id);
      assert.deepEqual(marks.map((mark) => mark.enrolmentId), roster.map((entry) => entry.id));
      assert.ok(marks.every((mark) => mark.score?.gte(0) && mark.score.lte(item.maxMark) && mark.updatedAt <= item.submittedAt!));
    }
  }
});

test("all results agree with Checkpoint 1 and have valid publication metadata", () => {
  const data = buildDemo();
  assert.ok(data.marks.some((mark) => mark.score?.eq(0)));
  assert.ok(data.results.some((row) => row.finalPercentage?.eq("49.99")));
  assert.ok(data.results.some((row) => row.finalPercentage?.eq(50)));
  assert.ok(new Set(data.results.map((row) => row.grade)).size >= 8);
  for (const row of data.results) {
    const inputs = data.marks.filter((mark) => mark.enrolmentId === row.enrolmentId).map((mark) => {
      const item = data.assessments.find((item) => item.id === mark.assessmentId)!;
      assert.ok(row.calculatedAt && item.releasedAt && row.calculatedAt >= item.releasedAt);
      return { score: mark.score, maxMark: item.maxMark, weight: item.weight };
    });
    const calculated = calculateResult(inputs);
    assert.ok(calculated.ok);
    assert.ok(row.finalPercentage?.eq(calculated.value.finalPercentage));
    assert.equal(row.grade, calculated.value.grade);
    assert.equal(row.outcome, calculated.value.outcome);
    if (row.status === "DRAFT") {
      assert.equal(row.publishedAt, null);
      assert.equal(row.publishedById, null);
    } else {
      assert.equal(row.publishedById, adminId);
      assert.ok(row.calculatedAt && row.publishedAt && row.publishedAt >= row.calculatedAt);
    }
  }
});

test("Checkpoint 2 classifies every module as intended", () => {
  const summaries = demoSummaries(buildDemo());
  assert.deepEqual(summaries.map((row) => [row.name, row.status]), [
    ["Web Development", "PUBLISHED"], ["Computer Networks", "PUBLISHED"], ["Artificial Intelligence", "READY"],
    ["Cybersecurity", "DRAFT"], ["Data Analytics", "PUBLISHED"],
  ]);
  assert.deepEqual(summarizeOfferings(summaries).counts, { total: 5, READY: 1, DRAFT: 1, PUBLISHED: 3, BLOCKED: 0 });
  assert.ok(summaries.every((row) => row.releasedWeight === "100" && !row.issues.length && !row.warnings.length));
});

test("demo001 has two published results in S1 and one in incomplete S2", () => {
  const data = buildDemo();
  const rows = data.courses.map((course) => {
    const enrolment = data.enrolments.find((entry) => entry.studentId === "STUDENT-001" && entry.courseId === course.id);
    assert.ok(enrolment);
    const result = data.results.find((row) => row.enrolmentId === enrolment.id && row.status === "PUBLISHED");
    return [course.semester, result?.finalPercentage?.toFixed(2), result?.grade, result?.outcome];
  });
  assert.deepEqual(rows, [
    ["2026-S1", "76.00", "A", "PASS"], ["2026-S1", "45.00", "D", "FAIL"],
    ["2026-S2", undefined, undefined, undefined], ["2026-S2", undefined, undefined, undefined],
    ["2026-S2", "70.00", "B+", "PASS"],
  ]);
});

test("exactly one explicit mode and separate apply permission are required", () => {
  assert.equal(demoMode(["--dry-run"], local), "--dry-run");
  for (const args of [[], ["--other"], ["--dry-run", "--apply"], ["--dry-run", "--dry-run"], ["--apply"]]) {
    assert.throws(() => demoMode(args, local), DemoError);
  }
  const allowed = { ...local, SMS_ALLOW_RESULTS_DEMO: "1" };
  assert.equal(demoMode(["--apply"], allowed), "--apply");
  for (const mode of ["--dry-run", "--apply"]) {
    assert.throws(() => demoMode([mode], { ...allowed, NODE_ENV: "production" }), DemoError);
  }
});

test("local connections pin loopback, public schema and read-only dry runs", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    const config = localConnection({ ...local, DATABASE_URL: `postgres://${host}/sms_db` }, true);
    assert.equal(config.host, host === "[::1]" ? "::1" : "127.0.0.1");
    assert.equal(config.database, "sms_db");
    assert.match(config.options, /search_path=public.*default_transaction_read_only=on/);
  }
});

test("unsafe targets and routing overrides fail without echoing connection details", () => {
  for (const url of ["invalid", "postgres://remote.invalid/sms_db", "postgres://localhost@remote.invalid/sms_db",
    "https://localhost/sms_db", "postgres://localhost/sms_test", "postgres://localhost/sms_db?schema=private",
    local.DATABASE_URL + "&schema=private", local.DATABASE_URL + "&host=remote.invalid",
    local.DATABASE_URL + "&%68ost=remote.invalid", local.DATABASE_URL + "&options=unsafe",
    local.DATABASE_URL + "&sslmode=disable&sslmode=require", local.DATABASE_URL + "&connectionString=unsafe"]) {
    assert.throws(() => localConnection({ ...local, DATABASE_URL: url }, false),
      (error) => error instanceof DemoError && !error.message.includes(url));
  }
  for (const key of ["PGHOST", "PGHOSTADDR", "PGDATABASE", "PGPORT", "PGOPTIONS", "PGSERVICE", "PGSERVICEFILE"]) {
    assert.throws(() => localConnection({ ...local, [key]: "override" }, true), DemoError);
  }
});

test("an empty fixture scope permits insertion and complete fixtures are a no-op in any order", () => {
  const expected = buildDemo();
  assert.equal(checkExisting(expected, {
    courses: [], assignments: [], enrolments: [], assessments: [], marks: [], results: [],
  }), "insert");
  const stored = buildDemo();
  stored.marks.reverse();
  stored.results.reverse();
  assert.equal(checkExisting(expected, stored), "unchanged");
});

test("missing, duplicate or conflicting records cannot be silently repaired", () => {
  const expected = buildDemo();
  const changes: ((data: DemoData) => void)[] = [
    (data) => data.courses.pop(),
    (data) => { data.courses[0].id = "unrelated"; },
    (data) => { data.assignments[0].lecturerId = "someone-else"; },
    (data) => { data.enrolments[0] = data.enrolments[1]; },
    (data) => { data.assessments[0].status = "DRAFT"; },
    (data) => { data.marks[0].score = new Prisma.Decimal(25); },
    (data) => data.results.pop(),
    (data) => { data.results[0].grade = "B"; },
    (data) => { data.results[20].finalPercentage = new Prisma.Decimal("69.11"); },
    (data) => { data.results = data.results.filter((row) => row.status !== "DRAFT"); },
  ];
  for (const change of changes) {
    const actual = buildDemo();
    change(actual);
    assert.throws(() => checkExisting(expected, actual), DemoError);
  }
});

test("later publication and newly generated complete drafts are preserved", () => {
  const stored = buildDemo();
  const later = new Date("2026-12-26T00:00:00Z");
  for (const row of stored.results.filter((row) => row.status === "DRAFT")) {
    Object.assign(row, { status: "PUBLISHED", publishedAt: later, publishedById: adminId, updatedAt: later });
  }
  const ready = stored.courses.find((course) => course.name === "Artificial Intelligence")!;
  for (const entry of stored.enrolments.filter((row) => row.courseId === ready.id)) {
    const calculated = calculateResult(stored.assessments.filter((item) => item.courseId === ready.id).map((item) => ({
      ...item, score: stored.marks.find((mark) => mark.assessmentId === item.id && mark.enrolmentId === entry.id)!.score,
    })));
    assert.ok(calculated.ok);
    const { grade, outcome, finalPercentage } = calculated.value;
    stored.results.push({ id: "later-" + entry.id, enrolmentId: entry.id, status: "DRAFT", grade, outcome, finalPercentage,
      calculatedAt: later, createdAt: later, updatedAt: later, publishedAt: null, publishedById: null });
  }
  assert.equal(checkExisting(buildDemo(), stored), "unchanged");
  stored.results.pop();
  assert.throws(() => checkExisting(buildDemo(), stored), DemoError);
});
