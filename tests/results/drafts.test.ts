import assert from "node:assert/strict";
import { test } from "node:test";
import { DraftError, planDrafts } from "../../src/lib/results/drafts";
import { assessReadiness, type DraftOperation, type ReadinessInput } from "../../src/lib/results/readiness";

const source = new Date("2026-01-01");
const calculatedAt = new Date("2026-01-02");
const later = new Date("2026-01-03");

function fixture(): ReadinessInput {
  return {
    id: "course", name: "Test", code: "T", semester: "S", groupNumber: 1,
    enrolments: ["one", "two"].map((id) => ({
      id, studentId: id, courseId: "course", registeredAt: source, student: { status: "ACTIVE" },
    })),
    assessments: [{ id: "quiz", courseId: "course", weight: 100, maxMark: 20,
      status: "RELEASED", updatedAt: source, releasedAt: source }],
    marks: [
      { assessmentId: "quiz", enrolmentId: "two", score: 0, updatedAt: source },
      { assessmentId: "quiz", enrolmentId: "one", score: 10, updatedAt: source },
    ],
    results: [],
  };
}

function plan(input: ReadinessInput, operation: DraftOperation, now = later) {
  return planDrafts({ ...input, course: input, summary: assessReadiness(input) }, operation, now);
}

function withDrafts() {
  const input = fixture();
  input.results = plan(input, "generate", calculatedAt).map((row) => ({
    ...row, status: "DRAFT", publishedAt: null, publishedById: null,
  }));
  return input;
}

test("drafts are matched by enrolment including a genuine zero", () => {
  const rows = plan(fixture(), "generate");
  assert.deepEqual(rows.map((row) => [row.enrolmentId, row.finalPercentage.toFixed(2), row.grade, row.outcome]), [
    ["one", "50.00", "C-", "PASS"], ["two", "0.00", "F-", "FAIL"],
  ]);
});

const invalid: Record<string, (input: ReadinessInput) => void> = {
  "empty roster": (input) => { input.enrolments = []; },
  "no assessments": (input) => { input.assessments = []; },
  "invalid maximum": (input) => { input.assessments[0].maxMark = 0; },
  "invalid weight": (input) => { input.assessments[0].weight = -1; },
  "short weight total": (input) => { input.assessments[0].weight = 99.99; },
  "unreleased assessment": (input) => { input.assessments[0].status = "SUBMITTED"; },
  "missing mark": (input) => { input.marks.pop(); },
  "null mark": (input) => { input.marks[0].score = null; },
  "excessive mark": (input) => { input.marks[0].score = 21; },
  "cross-course relationship": (input) => { input.marks[0].assessmentId = "other"; },
};
for (const [name, change] of Object.entries(invalid)) {
  test(`${name} prevents generation and recovery of stale drafts`, () => {
    const ready = fixture();
    const stale = withDrafts();
    stale.assessments[0].updatedAt = later;
    change(ready);
    change(stale);
    assert.throws(() => plan(ready, "generate"), DraftError);
    assert.throws(() => plan(stale, "recalculate"), DraftError);
  });
}

test("wrong operations, partial sets, displaced results and suspect registrations are refused", () => {
  assert.throws(() => plan(fixture(), "recalculate"), /no drafts/);
  assert.throws(() => plan(withDrafts(), "generate"), /already exist/);
  assert.throws(() => plan(fixture(), null as unknown as DraftOperation), /Invalid draft operation/);
  const input = withDrafts();
  input.enrolments[0].registeredAt = later;
  assert.throws(() => plan(input, "recalculate"), /predates/);
  input.enrolments[0].registeredAt = source;
  input.results[1].enrolmentId = "displaced";
  assert.throws(() => plan(input, "recalculate"), /roster/);
  input.results.pop();
  assert.throws(() => plan(input, "recalculate"), /roster/);
});

test("publication metadata, mixed and published sets remain protected even with other errors", () => {
  const input = withDrafts();
  input.results[0].publishedById = "admin";
  assert.throws(() => plan(input, "recalculate"), DraftError);
  for (const result of input.results) {
    Object.assign(result, { status: "PUBLISHED", publishedById: "admin", publishedAt: later });
    for (const operation of ["generate", "recalculate"] as const) {
      assert.throws(() => plan(input, operation), /locked/);
    }
  }
  input.marks.pop();
  assert.throws(() => plan(input, "recalculate"), /locked/);
});

test("recalculation checks every result even when dates and stored grade bands look current", () => {
  const input = withDrafts();
  assert.deepEqual(plan(input, "recalculate"), []);
  input.results[0].finalPercentage = 51;
  assert.equal(assessReadiness(input).status, "DRAFT");
  const corrected = plan(input, "recalculate");
  assert.equal(corrected.length, 1);
  assert.equal(corrected[0].finalPercentage.toFixed(2), "50.00");
  input.results[0].grade = null;
  input.results[0].calculatedAt = null;
  assert.equal(assessReadiness(input).status, "BLOCKED");
  const [repaired] = plan(input, "recalculate");
  assert.ok(repaired.finalPercentage.eq(corrected[0].finalPercentage));
  assert.equal(repaired.grade, "C-");
  assert.equal(repaired.calculatedAt, later);
});

test("new source timestamps refresh stale calculations even at identical percentages", () => {
  const input = withDrafts();
  input.marks[0].updatedAt = later;
  const summary = assessReadiness(input);
  assert.equal(summary.status, "BLOCKED");
  assert.equal(summary.draftOperation, "recalculate");
  assert.throws(() => plan(input, "recalculate", calculatedAt), /future timestamp/);
  const changes = plan(input, "recalculate");
  assert.deepEqual(changes.map((row) => row.calculatedAt), [later, later]);
  input.results = input.results.map((row, index) => ({ ...row, ...changes[index] }));
  assert.equal(assessReadiness(input).status, "DRAFT");
  assert.deepEqual(plan(input, "recalculate"), []);
});
