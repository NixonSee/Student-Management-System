import { test } from "node:test";
import assert from "node:assert/strict";
import { assessReadiness, type ReadinessInput } from "../../src/lib/results/readiness";
import { prepareReview, readinessChecklist, resultStatistics } from "../../src/lib/results/review";
import type { OfferingDetail } from "../../src/lib/results/server/service";

const date = new Date("2026-01-10T00:00:00Z");

function fixture(): ReadinessInput {
  return {
    id: "course", code: "CC1", name: "Cloud", semester: "2026-S2", groupNumber: 1,
    enrolments: ["a", "b"].map((id) => ({
      id, courseId: "course", studentId: id, registeredAt: date, student: { status: "ACTIVE" },
    })),
    assessments: [
      { id: "quiz", courseId: "course", weight: "12.5", maxMark: 20, updatedAt: date, status: "RELEASED", releasedAt: date },
      { id: "exam", courseId: "course", weight: "57.5", maxMark: 100, updatedAt: date, status: "SUBMITTED", releasedAt: null },
    ],
    marks: [{ assessmentId: "quiz", enrolmentId: "a", updatedAt: date, score: 0 }],
    results: [],
  };
}

function review(): OfferingDetail {
  return {
    summary: assessReadiness(fixture()), version: "review", lecturers: ["Lecturer"],
    publication: null, publicationIssue: "Draft results required.",
    assessments: [
      { id: "quiz", name: "Quiz", weight: "12.5", maxMark: "20", type: "QUIZ", status: "RELEASED", releasedAt: date.toISOString() },
      { id: "exam", name: "Exam", weight: "57.5", maxMark: "100", type: "FINAL_EXAM", status: "SUBMITTED", releasedAt: null },
    ],
    enrolments: ["a", "b"].map((id) => ({
      id, studentNumber: "S" + id, name: "Student " + id, academicStatus: "ACTIVE", resultStatus: null,
      finalPercentage: null, grade: null, outcome: null,
    })),
    releasedMarks: [{ assessmentId: "quiz", enrolmentId: "a", score: "0" }],
  };
}

function completed(status: "DRAFT" | "PUBLISHED"): OfferingDetail {
  const detail = review();
  detail.summary = { ...detail.summary, status, issues: [], locked: status === "PUBLISHED", enrolmentCount: 3 };
  detail.enrolments = [
    { ...detail.enrolments[0], resultStatus: status, finalPercentage: "80.01", grade: "A+", outcome: "PASS" },
    { ...detail.enrolments[1], resultStatus: status, finalPercentage: "50.00", grade: "C-", outcome: "PASS" },
    { ...detail.enrolments[1], id: "c", studentNumber: "Sc", resultStatus: status, finalPercentage: "0.00", grade: "F-", outcome: "FAIL" },
  ];
  return detail;
}

test("allocated, released and remaining weights use assessment weights, not counts", () => {
  const detail = review();
  assert.equal(detail.summary.totalWeight, "70");
  assert.equal(detail.summary.releasedWeight, "12.5");
  assert.equal(prepareReview(detail).remaining, "30");
  const input = fixture();
  input.assessments[1].weight = 90;
  input.assessments[1].status = "RELEASED";
  detail.summary = assessReadiness(input);
  assert.equal(detail.summary.releasedWeight, "102.5");
  assert.equal(prepareReview(detail).remaining, null);
});

test("unreleased scores stay hidden even if supplied, zeros and missing marks are distinct", () => {
  const detail = review();
  detail.releasedMarks.push({ assessmentId: "exam", enrolmentId: "a", score: "73.36" });
  const view = prepareReview(detail);
  assert.deepEqual(view.students[0].scores, ["0", "Unreleased"]);
  assert.deepEqual(view.students[1].scores, ["Missing", "Unreleased"]);
  assert.equal(JSON.stringify(view).includes("73.36"), false);
  assert.equal(view.columns[0].complete, 1);
  assert.equal(view.students[0].finalPercentage, null);
});

test("invalid and null released marks do not count as complete", () => {
  const detail = review();
  detail.releasedMarks[0].score = "20.01";
  detail.releasedMarks.push({ assessmentId: "quiz", enrolmentId: "b", score: null });
  const view = prepareReview(detail);
  assert.equal(view.columns[0].complete, 0);
  assert.deepEqual(view.students.map((student) => student.scores[0]), ["Invalid", "Missing"]);
});

test("unreleased assessments leave checks pending, with actual blockers and warnings separate", () => {
  const input = fixture();
  input.enrolments[0].student.status = "SUSPENDED";
  input.marks.push({ ...input.marks[0], enrolmentId: "b" });
  const summary = assessReadiness(input);
  const checklist = readinessChecklist(summary);
  assert.equal(summary.warnings.length, 1);
  assert.equal(summary.missingMarkCount, 0);
  assert.equal(checklist.find((row) => row.label === "All marks available")?.state, "Pending");
  assert.equal(checklist.find((row) => row.label === "All assessments released")?.state, "Blocked");
  assert.equal(checklist.find((row) => row.label === "Students enrolled")?.state, "Passed");
  assert.deepEqual(checklist.flatMap((row) => row.messages), summary.issues.map((issue) => issue.message));
});

test("a ready offering has no pending checks before draft generation", () => {
  const input = fixture();
  input.assessments = [{ ...input.assessments[0], weight: 100 }];
  input.marks.push({ ...input.marks[0], enrolmentId: "b" });
  const summary = assessReadiness(input);
  assert.equal(summary.status, "READY");
  const checklist = readinessChecklist(summary);
  assert.equal(checklist.find((item) => item.label === "Result records consistent")?.state, "Not applicable");
  assert.ok(checklist.every((item) => item.state !== "Pending"));
});

for (const status of ["DRAFT", "PUBLISHED"] as const) {
  test(`${status} statistics use all stored results and all eleven bands in academic order`, () => {
    const detail = completed(status);
    const stats = resultStatistics(detail);
    assert.ok(stats);
    assert.equal(stats.average, "43.34");
    assert.equal(stats.passRate, "66.67");
    assert.equal(stats.passes, 2);
    assert.equal(stats.failures, 1);
    assert.deepEqual(stats.distribution.map((band) => band.grade),
      ["A+", "A", "B+", "B", "C+", "C", "C-", "D", "F+", "F", "F-"]);
    assert.deepEqual(stats.distribution.map((band) => band.count), [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
}

test("blocked, ready, incomplete, mixed and inconsistent result sets have no statistics", () => {
  const detail = completed("DRAFT");
  for (const status of ["READY", "BLOCKED"] as const) {
    assert.equal(resultStatistics({ ...detail, summary: { ...detail.summary, status } }), null);
  }
  assert.equal(resultStatistics({ ...detail, enrolments: detail.enrolments.slice(1) }), null);
  detail.enrolments[0].resultStatus = "PUBLISHED";
  assert.equal(resultStatistics(detail), null);
  detail.enrolments[0].resultStatus = "DRAFT";
  detail.enrolments[0].grade = "F";
  assert.equal(resultStatistics(detail), null);
});

test("a partial publication remains locked when blocked and the checklist explains the mismatch", () => {
  const input = fixture();
  input.results.push({ enrolmentId: "a", status: "PUBLISHED", calculatedAt: date, finalPercentage: 80,
    grade: "A+", outcome: "PASS", publishedAt: date, publishedById: "admin" });
  const summary = assessReadiness(input);
  assert.equal(summary.locked, true);
  assert.equal(summary.status, "BLOCKED");
  assert.ok(readinessChecklist(summary).some((row) => row.messages.some((message) => message.includes("locked"))));
});
