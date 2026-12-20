import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectMarkEntries, toMarkEntries, validateScore } from "../../src/lib/lecturer/mark-validation";
import { applyMarkAction, type MarkState } from "../../src/lib/lecturer/mark-workflow";
import { courses, getCourseRoster, initialAssessments, initialMarks } from "../../src/lib/lecturer/mock-data";
import type { Assessment, MarkEntries, RosterEntry } from "../../src/lib/lecturer/types";

const assessment: Assessment = {
  id: "ASSESSMENT-1", courseId: "COURSE-A", name: "Test 1",
  type: "TEST", maxMark: 20, weight: 30, status: "DRAFT",
};
const roster: RosterEntry[] = [
  { enrolmentId: "ENR-1", courseId: "COURSE-A", studentId: "STUDENT-1", studentNumber: "DEMO001", studentName: "Demo Student 001" },
  { enrolmentId: "ENR-2", courseId: "COURSE-A", studentId: "STUDENT-2", studentNumber: "DEMO002", studentName: "Demo Student 002" },
];
const complete = { "ENR-1": "0", "ENR-2": "19.75" };
const draft: MarkState = { assessments: [assessment], marks: [] };
const now = "2026-12-19T10:00:00.000Z";
const baseRequest = { assessmentId: assessment.id, courseId: assessment.courseId, lecturerId: "LECTURER-1", now };

function apply(state: MarkState, action: "save" | "submit" | "release", entries: MarkEntries = complete) {
  return applyMarkAction(state, { ...baseRequest, action, entries }, roster);
}

test("score validation accepts zero, maximum, decimals and blank draft marks", () => {
  for (const [input, expected] of [["0", 0], ["20", 20], ["1.25", 1.25], ["", null], ["  ", null]] as const) {
    assert.deepEqual(validateScore(input, 20), { ok: true, score: expected });
  }
});

test("score validation rejects negative, over-max, nonnumeric and precision errors", () => {
  for (const input of ["-1", "20.01", "1.234", "abc", "Infinity", "1e1", "0x10", "1,5", "NaN"]) {
    assert.equal(validateScore(input, 20).ok, false, input);
  }
});

test("mark progress distinguishes zero, missing and invalid", () => {
  assert.deepEqual(inspectMarkEntries({ "ENR-1": "0", "ENR-2": "21" }, roster, 20), {
    scores: { "ENR-1": 0 }, errors: { "ENR-2": "Mark must be between 0 and 20." }, entered: 1, missing: 0, invalid: 1,
  });
  assert.equal(inspectMarkEntries({ "ENR-1": "0" }, roster, 20).missing, 1);
});

test("save draft permits missing marks and stores zero as a numeric score", () => {
  const result = apply(draft, "save", { "ENR-1": "0" });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.state.assessments[0].status, "DRAFT");
  assert.equal(result.state.marks.length, 2);
  assert.deepEqual(result.state.marks.map((mark) => mark.score), [0, null]);
  assert.deepEqual(toMarkEntries(result.state.marks, assessment.id), { "ENR-1": "0", "ENR-2": "" });
  assert.equal(draft.marks.length, 0);
});

test("draft saves are upserts, keeping one mark per assessment and enrolment", () => {
  const first = apply(draft, "save");
  assert.ok(first.ok);
  const second = apply(first.state, "save", { ...complete, "ENR-1": "10" });
  assert.ok(second.ok);
  assert.equal(second.state.marks.length, 2);
  assert.equal(second.state.marks[0].id, first.state.marks[0].id);
  assert.equal(second.state.marks[0].score, 10);
  assert.equal(first.state.marks[0].score, 0);
});

test("invalid scores cannot be saved or submitted", () => {
  for (const action of ["save", "submit"] as const) {
    assert.equal(apply(draft, action, { ...complete, "ENR-2": "21" }).ok, false);
  }
});

test("submission requires every enrolled student's valid mark", () => {
  assert.equal(apply(draft, "submit", { "ENR-1": "0" }).ok, false);
  assert.equal(apply(draft, "submit", {}).ok, false);
  const submitted = apply(draft, "submit");
  assert.ok(submitted.ok);
  assert.equal(submitted.state.assessments[0].status, "SUBMITTED");
  assert.equal(submitted.state.assessments[0].submittedAt, now);
  assert.equal(submitted.state.assessments[0].submittedById, "LECTURER-1");
  assert.deepEqual(submitted.state.marks.map((mark) => mark.score), [0, 19.75]);
});

test("submitted marks cannot be edited or submitted twice", () => {
  const result = apply(draft, "submit");
  assert.ok(result.ok);
  assert.equal(apply(result.state, "save").ok, false);
  assert.equal(apply(result.state, "submit").ok, false);
});

test("release is only permitted after submission and preserves saved scores", () => {
  assert.equal(apply(draft, "release").ok, false);
  const submitted = apply(draft, "submit");
  assert.ok(submitted.ok);
  const released = apply(submitted.state, "release", { "ENR-1": "20" });
  assert.ok(released.ok);
  assert.equal(released.state.assessments[0].status, "RELEASED");
  assert.equal(released.state.assessments[0].releasedAt, now);
  assert.deepEqual(released.state.marks, submitted.state.marks);
  assert.equal(apply(released.state, "save").ok, false);
  assert.equal(apply(released.state, "submit").ok, false);
  assert.equal(apply(released.state, "release").ok, false);
});

test("release rejects a submitted assessment with incomplete or invalid persisted marks", () => {
  const submitted = apply(draft, "submit");
  assert.ok(submitted.ok);
  assert.equal(apply({ ...submitted.state, marks: submitted.state.marks.slice(0, 1) }, "release").ok, false);
  assert.equal(apply({ ...submitted.state, marks: submitted.state.marks.map((mark) => ({ ...mark, score: 99 })) }, "release").ok, false);
});

test("foreign enrolments and wrong course IDs are rejected", () => {
  assert.equal(apply(draft, "save", { ...complete, "ENR-OUTSIDE": "10" }).ok, false);
  assert.equal(applyMarkAction(draft, { ...baseRequest, action: "submit", entries: complete, courseId: "COURSE-B" }, roster).ok, false);
  assert.equal(applyMarkAction(draft, { ...baseRequest, action: "save", entries: complete }, [{ ...roster[0], courseId: "COURSE-B" }]).ok, false);
});

test("empty or duplicate roster entries cannot be submitted", () => {
  const request = { ...baseRequest, action: "submit" as const, entries: complete };
  assert.equal(applyMarkAction(draft, request, []).ok, false);
  assert.equal(applyMarkAction(draft, request, [roster[0], roster[0]]).ok, false);
});

test("saving one assessment preserves all other assessments and marks", () => {
  const other = { ...assessment, id: "ASSESSMENT-2" };
  const otherMark = { id: "MARK-OTHER", assessmentId: other.id, enrolmentId: "ENR-1", score: 10, updatedAt: now };
  const state = { assessments: [assessment, other], marks: [otherMark] };
  const result = apply(state, "submit");
  assert.ok(result.ok);
  assert.deepEqual(result.state.assessments[1], other);
  assert.deepEqual(result.state.marks.find((mark) => mark.id === otherMark.id), otherMark);
});

test("demo rosters match course counts and every initial mark belongs to its course", () => {
  for (const course of courses) {
    const rows = getCourseRoster(course.id);
    assert.equal(rows.length, course.enrolledStudents);
    assert.equal(new Set(rows.map((row) => row.enrolmentId)).size, rows.length);
    for (const item of initialAssessments.filter((item) => item.courseId === course.id)) {
      const saved = initialMarks.filter((mark) => mark.assessmentId === item.id);
      assert.equal(new Set(saved.map((mark) => mark.enrolmentId)).size, saved.length);
      for (const mark of saved) {
        assert.ok(rows.some((row) => row.enrolmentId === mark.enrolmentId));
        assert.ok(validateScore(String(mark.score), item.maxMark).ok);
      }
      if (item.status === "RELEASED") assert.equal(saved.length, rows.length);
    }
  }
});
