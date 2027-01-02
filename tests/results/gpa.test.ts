import test from "node:test";
import assert from "node:assert/strict";
import { academicStanding, type GpaSemester } from "../../src/lib/results/gpa";
import { getGradeDetails } from "../../src/lib/results/grading";

// Grade points always come from the grading scale, as they do for published results.
function semester(label: string, modules: [credits: number | null, grade: string][]): GpaSemester {
  return { semester: label, modules: modules.map(([credits, grade]) => {
    const band = getGradeDetails(grade);
    assert.ok(band.ok);
    return { credits, gradePoint: band.value.gradePoint };
  }) };
}

const summary = (standings: ReturnType<typeof academicStanding>) =>
  standings.map(({ semester, credits, gpa, cumulativeCredits, cgpa }) => [semester, credits, gpa, cumulativeCredits, cgpa]);

test("reference student SE2501001: credit-weighted GPA per semester and CGPA across academic years", () => {
  // Published grades and credit hours as recorded for SE2501001.
  const record = [
    semester("2025-S1", [[4, "A"], [3, "B"], [3, "A+"], [2, "A+"], [3, "A+"]]),
    semester("2025-S2", [[3, "A"], [3, "A"], [4, "B+"], [2, "A+"], [3, "A"]]),
    semester("2026-S1", [[3, "B+"], [3, "A+"], [3, "B"], [4, "B+"], [3, "A"], [3, "A"]]),
    semester("2026-S2", [[3, "A"], [4, "A+"], [3, "A+"], [3, "A+"]]),
  ];
  assert.deepEqual(summary(academicStanding(record)), [
    ["2025-S1", 15, "3.72", 15, "3.72"],
    ["2025-S2", 15, "3.63", 30, "3.68"],
    ["2026-S1", 19, "3.49", 49, "3.60"],
    ["2026-S2", 13, "3.93", 62, "3.67"],
  ]);
  // A historical CGPA only ever depends on its own and earlier semesters.
  assert.deepEqual(summary(academicStanding(record.slice(0, 2))), summary(academicStanding(record)).slice(0, 2));
});

test("CGPA weights by credits instead of averaging semester GPAs, and failures count", () => {
  const standings = academicStanding([semester("2024-S1", [[4, "A+"]]), semester("2024-S2", [[1, "F-"]])]);
  assert.deepEqual(summary(standings), [["2024-S1", 4, "4.00", 4, "4.00"], ["2024-S2", 1, "0.00", 5, "3.20"]]);
  const failed = academicStanding([semester("2024-S1", [[3, "A"], [3, "F"]])]);
  // (3.70 x 3 + 1.00 x 3) / 6 = 2.35: a published F keeps its grade point.
  assert.equal(failed[0].gpa, "2.35");
});

test("only the final values are rounded, half up, without floating point drift", () => {
  // 2.70 / 8 = 0.3375 exactly; 0.10 + 0.20 style sums stay exact.
  assert.equal(academicStanding([semester("2024-S1", [[1, "C+"], [7, "F-"]])])[0].gpa, "0.34");
  assert.equal(academicStanding([semester("2024-S1", [[1, "D"], [7, "F-"]])])[0].gpa, "0.21");
  assert.equal(academicStanding([semester("2024-S1", [[1, "A+"], [2, "F-"]])])[0].gpa, "1.33");
  assert.equal(academicStanding([semester("2024-S1", [[3, "B+"], [3, "B+"], [3, "B+"]])])[0].gpa, "3.30");
});

test("missing or invalid credit hours are never invented and make dependent values unavailable", () => {
  for (const credits of [null, -3, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const standings = academicStanding([
      semester("2024-S1", [[4, "A"]]),
      semester("2024-S2", [[3, "A"], [credits, "A+"]]),
      semester("2025-S1", [[3, "B"]]),
    ]);
    assert.deepEqual(summary(standings), [
      ["2024-S1", 4, "3.70", 4, "3.70"],
      ["2024-S2", null, null, null, null],
      // Its own GPA is still exact, but the CGPA would silently omit the unknown module.
      ["2025-S1", 3, "3.00", null, null],
    ]);
  }
});

test("zero-credit and empty semesters have no GPA, and zero credits leave the CGPA unchanged", () => {
  const standings = academicStanding([semester("2024-S1", [[3, "A"]]), semester("2024-S2", [[0, "A+"]])]);
  assert.deepEqual(summary(standings), [["2024-S1", 3, "3.70", 3, "3.70"], ["2024-S2", 0, null, 3, "3.70"]]);
  assert.deepEqual(summary(academicStanding([semester("2024-S1", [[0, "B"]])])), [["2024-S1", 0, null, 0, null]]);
  assert.deepEqual(summary(academicStanding([semester("2024-S1", [])])), [["2024-S1", null, null, null, null]]);
  assert.deepEqual(academicStanding([]), []);
});

test("grade points outside the scale are rejected rather than used", () => {
  for (const gradePoint of [Number.NaN, -1, 4.5, 3.705]) {
    const [standing] = academicStanding([{ semester: "2024-S1", modules: [{ credits: 3, gradePoint }] }]);
    assert.equal(standing.gpa, null);
    assert.equal(standing.cgpa, null);
  }
});
