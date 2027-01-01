import assert from "node:assert/strict";
import { test } from "node:test";
import type { CohortSource } from "../../src/lib/results/cohort-dashboard";
import { planSemesterPublication, semesterFingerprint } from "../../src/lib/results/semester-publication";
import { cohortVersion } from "../../src/lib/results/server/service";
import { DS, group, members, SE, type Member } from "./cohort-fixture";

const S1 = { programme: SE, intake: "2026-01", semester: "2026-S1" };
const scored = (prefix: string, count: number, score: number, intake = "2026-01", programme = SE) =>
  members(prefix, count, programme, intake, score);

// A semester across two teaching groups of DB, legacy drafts in AI and a historical WEB publication.
function semester(): CohortSource[] {
  const jan: Member[] = [["a1", SE, "2026-01", 70], ["a2", SE, "2026-01", 70], ["a3", SE, "2026-01", 40]];
  return [
    group("DB-1", "DB", 1, jan.slice(0, 2)), group("DB-2", "DB", 2, jan.slice(2)),
    group("AI-1", "AI", 1, jan, "DRAFTS"),
    group("WEB-1", "WEB", 1, jan, "PUBLISHED"),
  ];
}

function refused(sources: CohortSource[], key = S1) {
  const plan = planSemesterPublication(sources, key);
  assert.equal(plan.ok, false);
  assert.equal("writes" in plan, false, "a refused plan has nothing to write");
  return plan;
}

test("a ready semester publishes every remaining group, replacing drafts and preserving history", () => {
  const sources = semester();
  const plan = planSemesterPublication(sources, S1);
  assert.ok(plan.ok);
  assert.deepEqual(plan.offeringIds, ["AI-1", "DB-1", "DB-2", "WEB-1"]);
  assert.deepEqual(plan.studentIds, ["a1", "a2", "a3"]);
  assert.deepEqual(plan.writes.map((write) => [write.enrolmentId, write.resultId, write.finalPercentage, write.grade, write.outcome]), [
    // Legacy drafts held 90.00 A+; the current marks (70, 70, 40) replace them.
    ["AI-1/a1", "AI-1/a1/result", "70.00", "B+", "PASS"],
    ["AI-1/a2", "AI-1/a2/result", "70.00", "B+", "PASS"],
    ["AI-1/a3", "AI-1/a3/result", "40.00", "D", "FAIL"],
    ["DB-1/a1", null, "70.00", "B+", "PASS"],
    ["DB-1/a2", null, "70.00", "B+", "PASS"],
    ["DB-2/a3", null, "40.00", "D", "FAIL"],
  ]);
  // Values are exactly the 9D preview the administrator reviewed.
  for (const write of plan.writes) {
    const source = sources.find((item) => item.enrolments.some((entry) => entry.id === write.enrolmentId))!;
    assert.ok(source.preview.state === "AVAILABLE");
    const row = source.preview.rows.find((item) => item.enrolmentId === write.enrolmentId)!;
    assert.deepEqual([write.finalPercentage, write.grade, write.outcome], [row.finalPercentage, row.grade, row.outcome]);
  }
  // Historical published results are never part of the write set.
  assert.equal(plan.writes.some((write) => write.enrolmentId.startsWith("WEB-1")), false);
  assert.deepEqual(plan.summary, {
    programme: SE, intake: "2026-01", semester: "2026-S1", students: 3, studentsReceiving: 3,
    results: 6, create: 3, replaceDrafts: 3,
    moduleGroups: [
      { id: "AI-1", label: "AI AI Module · Group 1", students: 3 },
      { id: "DB-1", label: "DB DB Module · Group 1", students: 2 },
      { id: "DB-2", label: "DB DB Module · Group 2", students: 1 },
    ],
    preserved: { groups: [{ id: "WEB-1", label: "WEB WEB Module · Group 1" }], results: 3 },
  });
});

test("publication is refused unless every remaining group is ready", () => {
  assert.equal(refused([...semester(), group("CN-1", "CN", 1, scored("a", 3, 60), "BLOCKED")]).code, "BLOCKED");
  assert.equal(refused([group("WEB-1", "WEB", 1, scored("a", 3, 60), "PUBLISHED")]).code, "PUBLISHED");
  assert.equal(refused([group("WEB-1", "WEB", 1, scored("a", 2, 60), "INCONSISTENT"), group("DB-1", "DB", 1, scored("a", 2, 60))]).code,
    "BLOCKED");
  const unknown = refused(semester(), { ...S1, intake: "2026-02" });
  assert.deepEqual([unknown.code, unknown.offeringIds, unknown.studentIds], ["NOT_FOUND", [], []]);
  // A forged ready summary without a preview is still refused.
  const forged = group("DB-1", "DB", 1, scored("a", 2, 60));
  assert.equal(refused([{ ...forged, preview: { state: "UNAVAILABLE", reasons: ["x"] } }]).code, "BLOCKED");
  // Inconsistent previews (a missing row) are refused defensively.
  assert.ok(forged.preview.state === "AVAILABLE");
  assert.equal(refused([{ ...forged, preview: { ...forged.preview, rows: forged.preview.rows.slice(1) } }]).code, "INCONSISTENT");
});

test("mixed-intake and mixed-programme groups block publication for every affected cohort", () => {
  const sources = [
    group("WEB-2", "WEB", 2, [...scored("a", 2, 70), ...scored("b", 1, 70, "2026-03")]),
    group("MATH-1", "MATH", 1, [...scored("a", 2, 70), ...scored("d", 1, 70, "2026-01", DS)]),
    group("DB-1", "DB", 1, scored("a", 2, 70)),
    group("DB-9", "DB", 9, scored("z", 2, 70, "2026-07")),
  ];
  for (const key of [S1, { ...S1, intake: "2026-03" }, { ...S1, programme: DS }]) {
    const plan = refused(sources, key);
    assert.equal(plan.code, "REGISTRATION", JSON.stringify(key));
    assert.match(plan.reason, /Registration corrections are required before publication\./);
    assert.ok(plan.offeringIds.length > 0, "the affected groups are still identified for locking");
  }
  // An unrelated clean cohort in the same semester still publishes, without the mixed groups.
  const clean = planSemesterPublication(sources, { ...S1, intake: "2026-07" });
  assert.ok(clean.ok);
  assert.deepEqual(clean.offeringIds, ["DB-9"]);
  assert.ok(clean.writes.every((write) => write.enrolmentId.startsWith("DB-9/")));
});

test("the review version changes with any source change and never with navigation", () => {
  const sources = semester();
  const version = cohortVersion(sources, S1);
  assert.match(version ?? "", /^[0-9a-f]{64}$/);
  assert.equal(cohortVersion(semester(), { ...S1, programme: ` ${SE} ` }), version);
  assert.equal(cohortVersion(sources, { ...S1, intake: "2026-09" }), null);
  assert.equal(semesterFingerprint(sources, { ...S1, intake: "2026-09" }), null);
  // A changed mark, result, enrolment or roster anywhere in the cohort changes the version.
  const changed = sources.map((source) => source.offering.id === "DB-2" ? { ...source, fingerprint: source.fingerprint + "!" } : source);
  assert.notEqual(cohortVersion(changed, S1), version);
  assert.notEqual(cohortVersion([...sources, group("CN-1", "CN", 1, scored("a", 1, 60))], S1), version);
  // Module groups from other cohorts do not affect this version.
  assert.equal(cohortVersion([...sources, group("X-1", "X", 1, scored("q", 2, 60, "2026-05"))], S1), version);
});

test("publication messages never mention team members", () => {
  const plans = [planSemesterPublication(semester(), S1), refused(semester(), { ...S1, intake: "x" }),
    refused([group("WEB-2", "WEB", 2, [...scored("a", 1, 70), ...scored("b", 1, 70, "2026-03")])])];
  assert.doesNotMatch(JSON.stringify(plans), /member/i);
});
