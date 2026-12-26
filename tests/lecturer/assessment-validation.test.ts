import { test } from "node:test";
import assert from "node:assert/strict";
import { validateAssessment, totalWeight, canManageAssessment } from "../../src/lib/lecturer/assessment-validation";

const valid = { name: "Assignment 2", type: "ASSIGNMENT", maxMark: "100", weight: "30" };

test("valid assessment is accepted and name trimmed", () => {
  assert.deepEqual(validateAssessment({ ...valid, name: " Assignment 2 " }, [{ weight: 50 }]), {
    ok: true, value: { name: "Assignment 2", type: "ASSIGNMENT", maxMark: 100, weight: 30 },
  });
});

test("blank name and invalid type are rejected", () => {
  assert.equal(validateAssessment({ ...valid, name: "  " }, []).ok, false);
  assert.equal(validateAssessment({ ...valid, type: "OTHER" }, []).ok, false);
});

test("maximum mark must be positive and fit decimal(7,2)", () => {
  for (const maxMark of ["0", "-1", "100000", "1.123", "", "Infinity"]) {
    assert.equal(validateAssessment({ ...valid, maxMark }, []).ok, false);
  }
});

test("weight must be positive, within 100 and at most two decimal places", () => {
  for (const weight of ["0", "-1", "101", "1.123", ""]) {
    assert.equal(validateAssessment({ ...valid, weight }, []).ok, false);
  }
});

test("course weight cannot exceed 100 percent", () => {
  assert.equal(validateAssessment(valid, [{ weight: 71 }]).ok, false);
  assert.equal(validateAssessment(valid, [{ weight: 70 }]).ok, true);
});

test("fractional weights sum accurately", () => {
  assert.equal(totalWeight([{ weight: 33.33 }, { weight: 33.33 }, { weight: 33.34 }]), 100);
  assert.equal(validateAssessment({ ...valid, weight: "33.34" }, [{ weight: 33.33 }, { weight: 33.33 }]).ok, true);
});

test("only unmarked drafts can be edited or deleted", () => {
  assert.equal(canManageAssessment("DRAFT", false), true);
  assert.equal(canManageAssessment("DRAFT", true), false);
  assert.equal(canManageAssessment("SUBMITTED", false), false);
  assert.equal(canManageAssessment("SUBMITTED", true), false);
  assert.equal(canManageAssessment("RELEASED", false), false);
  assert.equal(canManageAssessment("RELEASED", true), false);
});
