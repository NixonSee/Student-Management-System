import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAssessmentRows, buildOverviewSummary } from "../../src/lib/lecturer/portal-summary";
import { courses, initialAssessments, initialMarks } from "../../src/lib/lecturer/mock-data";
import { applyMarkAction } from "../../src/lib/lecturer/mark-workflow";
import { getCourseRoster } from "../../src/lib/lecturer/mock-data";
import { toMarkEntries } from "../../src/lib/lecturer/mark-validation";

test("portal counts match saved marks and assigned course rosters", () => {
  const rows = buildAssessmentRows(initialAssessments, courses, initialMarks);
  assert.equal(rows.length, 5);
  const draft = rows.find((row) => row.assessment.id === "ASM001");
  assert.equal(draft?.entered, 30);
  assert.equal(draft?.total, 32);
  assert.equal(draft?.percentage, 93);
  assert.equal(draft?.href, "/lecturer/marks/COURSE001/ASM001");
  assert.equal(rows.find((row) => row.assessment.id === "ASM004")?.percentage, 100);
  assert.equal(rows.find((row) => row.assessment.id === "ASM002")?.entered, 0);
});

test("portal excludes unassigned courses and counts a zero score", () => {
  const assessment = initialAssessments[0];
  const sample = { ...initialMarks[0], score: 0 };
  const rows = buildAssessmentRows([assessment, { ...assessment, id: "OTHER", courseId: "UNASSIGNED" }], courses, [sample, sample]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entered, 1);
});

test("successful submission updates dashboard progress and status from the same state", () => {
  const roster = getCourseRoster("COURSE001");
  const entries = toMarkEntries(initialMarks, "ASM001");
  entries[roster[30].enrolmentId] = "0";
  entries[roster[31].enrolmentId] = "85.5";
  const result = applyMarkAction({ assessments: initialAssessments, marks: initialMarks }, {
    assessmentId: "ASM001", courseId: "COURSE001", action: "submit", entries, lecturerId: "DEMO-LECTURER-001", now: "2026-12-19T12:00:00Z",
  }, roster);
  assert.ok(result.ok);
  const row = buildAssessmentRows(result.state.assessments, courses, result.state.marks).find((item) => item.assessment.id === "ASM001");
  assert.equal(row?.percentage, 100);
  assert.equal(row?.assessment.status, "SUBMITTED");
});


test("overview cards and charts use the same initial lecturer workload", () => {
  const overview = buildOverviewSummary(initialAssessments, courses, initialMarks);
  assert.equal(overview.rows.length, 5);
  assert.equal(overview.savedMarks, 60);
  assert.equal(overview.requiredMarks, 158);
  assert.deepEqual(overview.statusCounts, { DRAFT: 4, SUBMITTED: 0, RELEASED: 1 });
  assert.deepEqual(overview.courseProgress.map(({ total, entered, remaining, percentage }) => ({ total, entered, remaining, percentage })), [
    { total: 64, entered: 30, remaining: 34, percentage: 47 },
    { total: 60, entered: 30, remaining: 30, percentage: 50 },
    { total: 34, entered: 0, remaining: 34, percentage: 0 },
  ]);
  assert.equal(overview.tasks.length, 4);
});

test("overview charts and task list update together on submit and release", () => {
  const roster = getCourseRoster("COURSE001");
  const entries = toMarkEntries(initialMarks, "ASM001");
  entries[roster[30].enrolmentId] = "0";
  entries[roster[31].enrolmentId] = "85.50";
  const request = {
    assessmentId: "ASM001", courseId: "COURSE001", entries, lecturerId: "DEMO-LECTURER-001", now: "2026-12-19T12:00:00Z",
  };
  const submitted = applyMarkAction({ assessments: initialAssessments, marks: initialMarks }, { ...request, action: "submit" }, roster);
  assert.ok(submitted.ok);
  const afterSubmit = buildOverviewSummary(submitted.state.assessments, courses, submitted.state.marks);
  assert.deepEqual(afterSubmit.statusCounts, { DRAFT: 3, SUBMITTED: 1, RELEASED: 1 });
  assert.equal(afterSubmit.savedMarks, 62);
  assert.equal(afterSubmit.requiredMarks, 158);
  assert.equal(afterSubmit.tasks[0].assessment.id, "ASM001");
  assert.equal(afterSubmit.tasks[0].assessment.status, "SUBMITTED");
  const released = applyMarkAction(submitted.state, { ...request, action: "release" }, roster);
  assert.ok(released.ok);
  const afterRelease = buildOverviewSummary(released.state.assessments, courses, released.state.marks);
  assert.deepEqual(afterRelease.statusCounts, { DRAFT: 3, SUBMITTED: 0, RELEASED: 2 });
  assert.equal(afterRelease.savedMarks, 62);
  assert.equal(afterRelease.tasks.length, 3);
  assert.ok(afterRelease.tasks.every((row) => row.assessment.id !== "ASM001"));
});

test("overview handles no assessments without invalid progress values", () => {
  const overview = buildOverviewSummary([], courses, []);
  assert.equal(overview.savedMarks, 0);
  assert.equal(overview.requiredMarks, 0);
  assert.deepEqual(overview.statusCounts, { DRAFT: 0, SUBMITTED: 0, RELEASED: 0 });
  assert.equal(overview.tasks.length, 0);
  assert.ok(overview.courseProgress.every(({ total, percentage }) => total === 0 && percentage === 0));
});

test("attention queue prioritises release then complete drafts then unfinished drafts", () => {
  const course = { ...courses[0], enrolledStudents: 1 };
  const base = initialAssessments[0];
  const incomplete = { ...base, id: "INCOMPLETE", status: "DRAFT" as const };
  const ready = { ...base, id: "READY", status: "DRAFT" as const };
  const submitted = { ...base, id: "SUBMITTED", status: "SUBMITTED" as const };
  const released = { ...base, id: "RELEASED", status: "RELEASED" as const };
  const overview = buildOverviewSummary([incomplete, ready, submitted, released], [course], [
    { ...initialMarks[0], assessmentId: ready.id, score: 0 },
  ]);
  assert.deepEqual(overview.tasks.map(row => row.assessment.id), ["SUBMITTED", "READY", "INCOMPLETE"]);
});
