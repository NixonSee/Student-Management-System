import assert from "node:assert/strict";
import { test } from "node:test";
import { compareSemesters, groupByAcademicYear, parseSemester } from "../../src/lib/results/academic-period";

test("agreed semester labels map to an academic year and term", () => {
  assert.deepEqual(parseSemester("2026-S1"), { label: "2026-S1", year: 2026, term: 1 });
  assert.deepEqual(parseSemester("2026-S2"), { label: "2026-S2", year: 2026, term: 2 });
  assert.deepEqual(parseSemester("  2027-S1 "), { label: "2027-S1", year: 2027, term: 1 });
});

test("any other label stays unmapped instead of being guessed", () => {
  for (const label of ["2026-S3", "2026-S0", "2026-s1", "26-S1", " 2026-S1x", "2026-S1 extra", "2026 S1",
    "2026-S01", "Y2S1", "DEMO-2026", "", "   ", "TEST"]) {
    assert.equal(parseSemester(label), null, JSON.stringify(label));
  }
  assert.equal(parseSemester(null as unknown as string), null);
});

test("semesters sort by year then term, with unmapped labels afterwards", () => {
  const labels = ["Legacy B", "2026-S2", "2025-S2", "TEST", "2026-S1", "2025-S1", "Legacy A"];
  assert.deepEqual([...labels].sort(compareSemesters),
    ["2025-S1", "2025-S2", "2026-S1", "2026-S2", "Legacy A", "Legacy B", "TEST"]);
  assert.equal(compareSemesters("2026-S1", " 2026-S1 "), 0);
});

test("grouping by academic year removes duplicates and keeps unmapped labels apart", () => {
  assert.deepEqual(groupByAcademicYear(["2026-S2", "2025-S1", "2026-S1", "2026-S2", " 2025-S1", "DEMO", "", "DEMO"]), {
    years: [
      { year: 2025, semesters: [{ label: "2025-S1", year: 2025, term: 1 }] },
      { year: 2026, semesters: [
        { label: "2026-S1", year: 2026, term: 1 }, { label: "2026-S2", year: 2026, term: 2 },
      ] },
    ],
    unmapped: ["DEMO"],
  });
  assert.deepEqual(groupByAcademicYear([]), { years: [], unmapped: [] });
});
