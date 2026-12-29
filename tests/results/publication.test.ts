import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDemo } from "../../scripts/results-demo-data";
import { publicationIssue } from "../../src/lib/results/publication";
import { assessReadiness, type ReadinessInput } from "../../src/lib/results/readiness";

const now = new Date("2026-12-29T00:00:00Z");
const changed = new Date("2026-12-28T00:00:00Z");

function drafts(): ReadinessInput {
  const data = buildDemo();
  const course = data.courses.find((row) => row.name === "Cybersecurity")!;
  const enrolments = data.enrolments.filter((row) => row.courseId === course.id);
  const ids = new Set(enrolments.map((row) => row.id));
  return {
    ...course, enrolments: enrolments.map((row) => ({ ...row, student: { status: "ACTIVE" } })),
    assessments: data.assessments.filter((row) => row.courseId === course.id),
    marks: data.marks.filter((row) => ids.has(row.enrolmentId)),
    results: data.results.filter((row) => ids.has(row.enrolmentId)),
  };
}

function issue(input: ReadinessInput) {
  return publicationIssue({ ...input, course: input, summary: assessReadiness(input) }, now);
}

test("existing demonstration drafts pass independent verification, including academic status warnings", () => {
  const input = drafts();
  assert.equal(issue(input), null);
  input.enrolments[0].student.status = "SUSPENDED";
  assert.equal(assessReadiness(input).warnings.length, 1);
  assert.equal(issue(input), null);
});

test("a plausible but wrong percentage in the same band fails without changing the draft", () => {
  const input = drafts();
  input.results[0].finalPercentage = "69.11";
  assert.equal(assessReadiness(input).status, "DRAFT");
  assert.match(issue(input)!, /Recalculate/);
  assert.equal(input.results[0].finalPercentage, "69.11");
});

test("a newer score invalidates a draft even when the final percentage is identical", () => {
  const input = drafts();
  // +1 on a 30% assignment and -0.30 on a 20-mark, 20% quiz cancel out.
  input.marks[0].score = 73;
  input.marks[1].score = 14.7;
  assert.equal(issue(input), null);
  input.marks[0].updatedAt = changed;
  assert.match(issue(input)!, /Recalculate/);
});

const invalid: Record<string, (input: ReadinessInput) => void> = {
  "empty roster": (input) => { input.enrolments = []; },
  "empty assessments": (input) => { input.assessments = []; },
  "missing drafts": (input) => { input.results = []; },
  "partial drafts": (input) => { input.results.pop(); },
  "duplicate draft": (input) => { input.results.push(input.results[0]); },
  "incorrect grade": (input) => { input.results[0].grade = "A+"; },
  "incorrect outcome": (input) => { input.results[0].outcome = "FAIL"; },
  "null percentage": (input) => { input.results[0].finalPercentage = null; },
  "missing calculation time": (input) => { input.results[0].calculatedAt = null; },
  "future calculation": (input) => { input.results[0].calculatedAt = new Date("2027-01-01"); },
  "invalid publication metadata": (input) => { input.results[0].publishedById = "admin"; },
  "mixed publication": (input) => {
    Object.assign(input.results[0], { status: "PUBLISHED", publishedById: "admin", publishedAt: now });
  },
  "missing score": (input) => { input.marks.pop(); },
  "null score": (input) => { input.marks[0].score = null; },
  "excessive score": (input) => { input.marks[0].score = 101; },
  "foreign mark": (input) => { input.marks[0].enrolmentId = "another-course"; },
  "invalid maximum": (input) => { input.assessments[0].maxMark = 0; },
  "invalid weight": (input) => { input.assessments[0].weight = -1; },
  "inexact total weight": (input) => { input.assessments[0].weight = 30.01; },
  "unreleased assessment": (input) => { input.assessments[0].status = "SUBMITTED"; },
  "missing release date": (input) => { input.assessments[0].releasedAt = null; },
  "changed assessment": (input) => { input.assessments[0].updatedAt = changed; },
  "newer registration": (input) => { input.enrolments[0].registeredAt = changed; },
  "replacement enrolment": (input) => { input.enrolments[0].id = "replacement"; },
};

for (const [name, change] of Object.entries(invalid)) {
  test(`publication rejects ${name}`, () => {
    const input = drafts();
    change(input);
    assert.ok(issue(input));
  });
}
