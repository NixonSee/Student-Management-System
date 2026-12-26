import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "../../src/generated/prisma/client";
import { getGradeDetails, gradePercentage } from "../../src/lib/results/grading";

// Independent expectations at both ends of each band, to two decimal places.
const bands = [
  [80, 100,   "A+", 4.00, "Distinction", "PASS"],
  [75, 79.99, "A",  3.70, "Distinction", "PASS"],
  [70, 74.99, "B+", 3.30, "Credit", "PASS"],
  [65, 69.99, "B",  3.00, "Credit", "PASS"],
  [60, 64.99, "C+", 2.70, "Pass", "PASS"],
  [55, 59.99, "C",  2.30, "Pass", "PASS"],
  [50, 54.99, "C-", 2.00, "Pass", "PASS"],
  [40, 49.99, "D",  1.70, "Fail (Marginal)", "FAIL"],
  [30, 39.99, "F+", 1.30, "Fail", "FAIL"],
  [20, 29.99, "F",  1.00, "Fail", "FAIL"],
  [0,  19.99, "F-", 0.00, "Fail", "FAIL"],
] as const;

for (const [minimum, upper, grade, gradePoint, classification, outcome] of bands) {
  test(`${grade} matches ${minimum} through ${upper} and the stored letter grade`, () => {
    const expected = { ok: true, value: { minimum, grade, gradePoint, classification, outcome } };
    assert.deepEqual(gradePercentage(minimum), expected);
    assert.deepEqual(gradePercentage(upper), expected);
    assert.deepEqual(getGradeDetails(grade), expected);
  });
}

test("percentage lookup accepts decimal strings and Prisma decimals without rounding", () => {
  assert.equal(gradePercentage("50.00").ok, true);
  const result = gradePercentage(new Prisma.Decimal("79.999"));
  assert.ok(result.ok);
  assert.equal(result.value.grade, "A");
});

test("invalid percentages are rejected before grading", () => {
  for (const value of [-0.01, 100.01, "100.0001", NaN, Infinity, -Infinity, "", " ", "abc", "0x20", new Prisma.Decimal(NaN)]) {
    assert.equal(gradePercentage(value).ok, false, String(value));
  }
});

test("unknown, blank and malformed stored grades are rejected", () => {
  for (const grade of ["", " ", "A++", "C +", "b", "E", "PASS", "toString"]) {
    assert.equal(getGradeDetails(grade).ok, false, grade);
  }
});
