import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "../../src/generated/prisma/client";
import {
  assessReadiness, assessReplaceableReadiness, summarizeOfferings, type ReadinessInput,
} from "../../src/lib/results/readiness";

const source = new Date("2026-11-10T01:00:00Z");
const calculatedAt = new Date("2026-11-11T01:00:00Z");
const later = new Date("2026-11-12T01:00:00Z");

function offering(): ReadinessInput {
  return {
    id: "module", code: "CS1", name: "Testing", semester: "2026-S2", groupNumber: 2,
    enrolments: ["e1", "e2"].map((id) => ({
      id, courseId: "module", studentId: "student-" + id, student: { status: "ACTIVE" }, registeredAt: source,
    })),
    assessments: [
      { id: "a", courseId: "module", weight: 60, maxMark: 50, status: "RELEASED", updatedAt: source, releasedAt: source },
      { id: "b", courseId: "module", weight: 40, maxMark: 20, status: "RELEASED", updatedAt: source, releasedAt: source },
    ],
    marks: [
      { assessmentId: "a", enrolmentId: "e1", score: 40, updatedAt: source },
      { assessmentId: "a", enrolmentId: "e2", score: 0, updatedAt: source },
      { assessmentId: "b", enrolmentId: "e1", score: 16, updatedAt: source },
      { assessmentId: "b", enrolmentId: "e2", score: 0, updatedAt: source },
    ],
    results: [],
  };
}

function withResults(status: "DRAFT" | "PUBLISHED") {
  const input = offering();
  input.results = [
    { enrolmentId: "e1", finalPercentage: 80, grade: "A+", outcome: "PASS" },
    { enrolmentId: "e2", finalPercentage: 0, grade: "F-", outcome: "FAIL" },
  ].map((row) => ({
    ...row, status, calculatedAt,
    publishedAt: status === "PUBLISHED" ? later : null,
    publishedById: status === "PUBLISHED" ? "admin" : null,
  }));
  return input;
}

function blocked(input: ReadinessInput, code: string) {
  const result = assessReadiness(input);
  assert.equal(result.status, "BLOCKED");
  assert.equal(result.canCalculate, false);
  assert.ok(result.issues.some((issue) => issue.code === code), code);
  return result;
}

test("complete released offering accepts genuine zeros and returns a lightweight summary", () => {
  const summary = assessReadiness(offering());
  assert.equal(summary.status, "READY");
  assert.equal(summary.canCalculate, true);
  assert.equal(summary.locked, false);
  assert.equal(summary.enrolmentCount, 2);
  assert.equal(summary.assessmentCount, 2);
  assert.equal(summary.releasedCount, 2);
  assert.equal(summary.totalWeight, "100");
  assert.equal(summary.releasedWeight, "100");
  assert.equal(summary.missingMarkCount, 0);
  assert.deepEqual(summary.issues, []);
  assert.deepEqual(summary.warnings, []);
  assert.equal("enrolments" in summary || "marks" in summary || "results" in summary, false);
});

test("an empty roster cannot be ready", () => {
  blocked({ ...offering(), enrolments: [], marks: [] }, "NO_ENROLMENTS");
});

test("zero assessments cannot be ready", () => {
  blocked({ ...offering(), assessments: [], marks: [] }, "NO_ASSESSMENTS");
});

test("weight shortfall includes the required adjustment", () => {
  const input = offering();
  input.assessments[0].weight = "30.00";
  assert.match(blocked(input, "WEIGHT_TOTAL").issues[0].message, /70%.*30%/);
});

test("fractional weights compare exactly at 99.99, 100 and 100.01", () => {
  const input = offering();
  input.assessments[0].weight = new Prisma.Decimal("66.67");
  input.assessments[1].weight = "33.32";
  assert.equal(blocked(input, "WEIGHT_TOTAL").totalWeight, "99.99");
  input.assessments[1].weight = "33.33";
  assert.equal(assessReadiness(input).status, "READY");
  input.assessments[1].weight = "33.34";
  assert.equal(blocked(input, "WEIGHT_TOTAL").totalWeight, "100.01");
});

test("invalid assessment weights and maxima are rejected", () => {
  for (const value of [0, -1, Infinity, NaN, " ", "bad"]) {
    const input = offering();
    input.assessments[0].maxMark = value;
    blocked(input, "INVALID_MAXIMUM");
    input.assessments[1].weight = value;
    assert.equal(blocked(input, "INVALID_WEIGHT").totalWeight, null);
  }
  const input = offering();
  input.assessments[0].weight = 101;
  blocked(input, "INVALID_WEIGHT");
});

for (const status of ["DRAFT", "SUBMITTED"] as const) {
  test(`${status} assessment blocks calculation without revealing its scores`, () => {
    const input = offering();
    input.assessments[0].status = status;
    input.assessments[0].releasedAt = null;
    input.marks[0].score = -50;
    input.marks[1].score = null;
    const summary = blocked(input, "UNRELEASED");
    assert.equal(summary.releasedCount, 1);
    assert.equal(summary.releasedWeight, "40");
    assert.equal(summary.missingMarkCount, 0);
    input.marks = input.marks.slice(2);
    assert.deepEqual(assessReadiness(input), summary);
  });
}

test("absent records and null scores count against the entire roster", () => {
  const input = offering();
  input.marks.pop();
  input.marks[0].score = null;
  assert.equal(blocked(input, "MISSING_MARKS").missingMarkCount, 2);
  input.marks = [];
  assert.equal(blocked(input, "MISSING_MARKS").missingMarkCount, 4);
});

test("negative, excessive and invalid released scores are blocked", () => {
  for (const score of [-0.01, 50.01, " ", "bad", NaN, new Prisma.Decimal(Infinity)]) {
    const input = offering();
    input.marks[0].score = score;
    blocked(input, "INVALID_SCORE");
  }
});

test("a duplicate mark cannot replace a missing mark", () => {
  const input = offering();
  input.marks[0] = input.marks[1];
  assert.equal(blocked(input, "DUPLICATE_MARK").missingMarkCount, 1);
});

test("unknown assessments and enrolments block even if all expected marks exist", () => {
  for (const link of [{ assessmentId: "other" }, { enrolmentId: "other" }]) {
    const input = offering();
    input.marks.push({ ...input.marks[0], ...link });
    blocked(input, "MARK_RELATIONSHIP");
  }
});

test("duplicate and cross-offering definitions and enrolments are inconsistent", () => {
  const input = offering();
  input.assessments[0].courseId = "other";
  blocked(input, "INVALID_ASSESSMENTS");
  input.enrolments[1].courseId = "other";
  blocked(input, "INVALID_ROSTER");
  const duplicate = offering();
  duplicate.enrolments[1].studentId = duplicate.enrolments[0].studentId;
  blocked(duplicate, "INVALID_ROSTER");
  duplicate.assessments[1].id = "a";
  blocked(duplicate, "INVALID_ASSESSMENTS");
});

test("unusual student statuses warn without removing required enrolments", () => {
  for (const status of ["GRADUATED", "SUSPENDED", "INACTIVE"] as const) {
    const input = offering();
    input.enrolments[0].student.status = status;
    const result = assessReadiness(input);
    assert.equal(result.status, "READY");
    assert.equal(result.warnings[0].code, "ACADEMIC_STATUS");
    input.marks.shift();
    blocked(input, "MISSING_MARKS");
  }
});

test("complete and current drafts can be recalculated", () => {
  const result = assessReadiness(withResults("DRAFT"));
  assert.equal(result.status, "DRAFT");
  assert.equal(result.canCalculate, true);
  assert.equal(result.draftCount, 2);
});

test("partial, duplicate and displaced draft results require review", () => {
  const input = withResults("DRAFT");
  input.results.pop();
  blocked(input, "RESULT_ROSTER");
  input.results.push({ ...input.results[0] });
  blocked(input, "RESULT_ROSTER");
  input.results[1].enrolmentId = "removed";
  blocked(input, "RESULT_ROSTER");
});

test("drafts require valid calculation metadata and matching percentage, grade and outcome", () => {
  for (const change of [{ grade: "A" }, { finalPercentage: null }, { finalPercentage: 101 }, { outcome: "FAIL" },
    { calculatedAt: null }, { publishedAt: later }, { publishedById: "admin" }]) {
    const input = withResults("DRAFT");
    Object.assign(input.results[0], change);
    blocked(input, "INVALID_RESULT");
  }
});

test("a new enrolment after calculation blocks the whole draft offering", () => {
  const input = withResults("DRAFT");
  input.enrolments.push({ ...input.enrolments[0], id: "e3", studentId: "s3", registeredAt: later });
  const result = blocked(input, "RESULT_ROSTER");
  assert.equal(result.missingMarkCount, 2);
  assert.ok(result.issues.some((issue) => issue.code === "STALE_DRAFT"));
});

test("newer marks, assessment edits, releases or registrations invalidate drafts", () => {
  for (const field of ["mark", "edit", "release", "registration"]) {
    const input = withResults("DRAFT");
    if (field === "mark") input.marks[1].updatedAt = later;
    if (field === "edit") input.assessments[0].updatedAt = later;
    if (field === "release") input.assessments[0].releasedAt = later;
    if (field === "registration") input.enrolments[0].registeredAt = later;
    blocked(input, "STALE_DRAFT");
  }
});

test("published results lock the offering even after source changes", () => {
  const input = withResults("PUBLISHED");
  const result = assessReadiness(input);
  assert.equal(result.status, "PUBLISHED");
  assert.equal(result.publishedCount, 2);
  assert.equal(result.locked, true);
  assert.equal(result.canCalculate, false);
  input.marks.pop();
  assert.equal(blocked(input, "MISSING_MARKS").locked, true);
});

test("mixed states, incomplete publication and orphan results are blocked and locked", () => {
  const input = withResults("PUBLISHED");
  input.results[1] = withResults("DRAFT").results[1];
  assert.equal(blocked(input, "MIXED_RESULTS").locked, true);
  input.results.pop();
  assert.equal(blocked(input, "RESULT_ROSTER").locked, true);
  input.enrolments = [];
  assert.equal(blocked(input, "RESULT_ROSTER").locked, true);
});

test("inconsistent publication metadata remains locked", () => {
  const input = withResults("PUBLISHED");
  input.results[0].publishedAt = source;
  assert.equal(blocked(input, "INVALID_RESULT").locked, true);
});

// Cohort readiness: stored drafts are replaced from current validated marks.
function replaceable(input: ReadinessInput, code?: string) {
  const result = assessReplaceableReadiness(input);
  assert.equal(result.draftOperation, null);
  if (code) {
    assert.equal(result.status, "BLOCKED", code);
    assert.ok(result.issues.some((issue) => issue.code === code), code);
  }
  return result;
}

test("replaceable readiness matches module readiness when no results exist", () => {
  for (const input of [offering(), { ...offering(), marks: [] }, { ...offering(), enrolments: [], marks: [] }]) {
    const { draftOperation, ...module } = assessReadiness(input);
    const { draftOperation: none, ...cohort } = replaceable(input);
    assert.deepEqual(cohort, module);
    assert.equal(none, null);
    assert.equal(draftOperation, module.status === "READY" ? "generate" : null);
  }
});

test("outdated draft values are ignored when drafts are replaceable", () => {
  const changes: ((input: ReadinessInput) => void)[] = [
    (input) => { input.marks[1].updatedAt = later; },
    (input) => { input.assessments[0].updatedAt = later; },
    (input) => { input.enrolments[0].registeredAt = later; },
    (input) => { input.results.pop(); },
    (input) => { input.results = []; },
    (input) => { Object.assign(input.results[0], { grade: "B", outcome: "FAIL", finalPercentage: 12.345 }); },
    (input) => { Object.assign(input.results[0], { finalPercentage: null, grade: null, outcome: null }); },
    (input) => { input.results[0].calculatedAt = null; },
    (input) => { input.enrolments.push({ ...input.enrolments[0], id: "e3", studentId: "s3", registeredAt: later });
      input.marks.push({ ...input.marks[0], enrolmentId: "e3" }, { ...input.marks[2], enrolmentId: "e3" }); },
  ];
  for (const change of changes) {
    const input = withResults("DRAFT");
    change(input);
    assert.equal(assessReadiness(input).status, input.results.length ? "BLOCKED" : "READY");
    const result = replaceable(input);
    assert.equal(result.status, "READY");
    assert.equal(result.canCalculate, true);
    assert.equal(result.locked, false);
    assert.equal(result.draftCount, input.results.length);
    assert.deepEqual(result.issues, []);
  }
  assert.equal(replaceable(withResults("DRAFT")).status, "READY");
});

test("replaceable drafts never bypass source validation", () => {
  const cases: [string, (input: ReadinessInput) => void][] = [
    ["MISSING_MARKS", (input) => { input.marks.pop(); }],
    ["INVALID_SCORE", (input) => { input.marks[0].score = 51; }],
    ["UNRELEASED", (input) => { input.assessments[0].status = "SUBMITTED"; }],
    ["WEIGHT_TOTAL", (input) => { input.assessments[0].weight = 30; }],
    ["DUPLICATE_MARK", (input) => { input.marks[0] = input.marks[1]; }],
    ["MARK_RELATIONSHIP", (input) => { input.marks.push({ ...input.marks[0], enrolmentId: "other" }); }],
    ["INVALID_ROSTER", (input) => { input.enrolments[1].studentId = input.enrolments[0].studentId; }],
    ["INVALID_ASSESSMENTS", (input) => { input.assessments[0].courseId = "other"; }],
  ];
  for (const [code, change] of cases) {
    const input = withResults("DRAFT");
    change(input);
    replaceable(input, code);
  }
});

test("replaceable drafts still block duplicate, displaced or published-looking records", () => {
  const duplicate = withResults("DRAFT");
  duplicate.results.push({ ...duplicate.results[0] });
  replaceable(duplicate, "RESULT_ROSTER");

  const displaced = withResults("DRAFT");
  displaced.results[1].enrolmentId = "removed";
  replaceable(displaced, "RESULT_ROSTER");

  for (const change of [{ publishedAt: later }, { publishedById: "admin" }]) {
    const input = withResults("DRAFT");
    Object.assign(input.results[0], change);
    assert.match(replaceable(input, "INVALID_RESULT").issues[0].message, /publication details/);
  }
});

test("published rows keep full checks when drafts are replaceable", () => {
  const published = replaceable(withResults("PUBLISHED"));
  assert.deepEqual([published.status, published.locked, published.publishedCount], ["PUBLISHED", true, 2]);

  const mixed = withResults("PUBLISHED");
  mixed.results[1] = withResults("DRAFT").results[1];
  assert.equal(replaceable(mixed, "MIXED_RESULTS").locked, true);

  const metadata = withResults("PUBLISHED");
  metadata.results[0].publishedAt = source;
  assert.equal(replaceable(metadata, "INVALID_RESULT").locked, true);

  const partial = withResults("PUBLISHED");
  partial.results.pop();
  replaceable(partial, "RESULT_ROSTER");
});

test("dashboard counts include each offering exactly once", () => {
  const summaries = [offering(), withResults("DRAFT"), withResults("PUBLISHED"), { ...offering(), marks: [] }];
  const { counts } = summarizeOfferings(summaries.map(assessReadiness));
  assert.deepEqual(counts, { total: 4, READY: 1, DRAFT: 1, PUBLISHED: 1, BLOCKED: 1 });
  assert.equal(summarizeOfferings([]).counts.total, 0);
});
