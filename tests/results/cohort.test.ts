import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cohortKey, cohortStatus, groupCohorts, offeringIssues, type Cohort, type CohortIssue, type CohortOffering,
} from "../../src/lib/results/cohort";
import { assessReplaceableReadiness, type ReadinessInput } from "../../src/lib/results/readiness";

const source = new Date("2026-11-10T01:00:00Z");
const calculatedAt = new Date("2026-11-11T01:00:00Z");
const publishedAt = new Date("2026-11-12T01:00:00Z");
const SE = "Software Engineering";
const DS = "Data Science";

type State = "READY" | "BLOCKED" | "PUBLISHED" | "INCONSISTENT" | "LEGACY_DRAFTS";
type Member = [studentId: string, programme: string, intake: string];

const seen: CohortIssue[] = [];

// One released assessment worth 100%. Every student scores 50 (C-, PASS).
function offering(id: string, code: string, name: string, groupNumber: number, members: Member[],
  state: State = "READY", semester = "2026-S1"): CohortOffering {
  const enrolments = members.map(([studentId]) => ({
    id: `${id}/${studentId}`, courseId: id, studentId, registeredAt: source, student: { status: "ACTIVE" as const },
  }));
  const input: ReadinessInput = {
    id, code, name, semester, groupNumber, enrolments,
    assessments: [{ id: id + "/final", courseId: id, maxMark: 100, weight: 100, status: "RELEASED",
      updatedAt: source, releasedAt: source }],
    marks: state === "BLOCKED" ? [] : enrolments.map((entry) => ({
      assessmentId: id + "/final", enrolmentId: entry.id, score: 50, updatedAt: source,
    })),
    results: [],
  };
  if (state === "PUBLISHED" || state === "INCONSISTENT") {
    input.results = enrolments.map((entry, index) => ({
      enrolmentId: entry.id, status: "PUBLISHED" as const, finalPercentage: 50, grade: "C-", outcome: "PASS",
      calculatedAt, publishedAt, publishedById: state === "INCONSISTENT" && index === 0 ? null : "admin",
    }));
  }
  if (state === "LEGACY_DRAFTS") {
    // Outdated calculated values that a fresh calculation will replace.
    input.results = enrolments.map((entry) => ({
      enrolmentId: entry.id, status: "DRAFT" as const, finalPercentage: 90, grade: "B", outcome: "FAIL",
      calculatedAt: null, publishedAt: null, publishedById: null,
    }));
  }
  return {
    id, code, name, semester, groupNumber,
    students: members.map(([studentId, programme, intake]) => ({ studentId, programme, intake })),
    summary: assessReplaceableReadiness(input),
  };
}

function range(prefix: string, from: number, to: number, programme = SE, intake = "2026-01"): Member[] {
  return Array.from({ length: to - from + 1 }, (_, index): Member => [`${prefix}${from + index}`, programme, intake]);
}

function cohorts(offerings: CohortOffering[]) {
  const grouped = groupCohorts(offerings);
  for (const cohort of grouped.cohorts) seen.push(...cohortStatus(cohort).issues);
  for (const entry of grouped.invalid) seen.push(...entry.issues);
  return grouped;
}

function find(list: Cohort[], programme: string, intake: string, semester = "2026-S1") {
  const cohort = list.find((item) => item.key === cohortKey({ programme, intake, semester }));
  assert.ok(cohort, `${programme} ${intake} ${semester}`);
  return cohort;
}

test("one intake across several teaching groups and modules is one cohort", () => {
  const students = range("S", 1, 40);
  const offerings = ["WEB", "CN", "AI", "DA", "DB"].flatMap((code) => [
    offering(code + "-1", code, code + " module", 1, students.slice(0, 20)),
    offering(code + "-2", code, code + " module", 2, students.slice(20)),
  ]);
  const { cohorts: list, unassigned, invalid } = cohorts(offerings);
  assert.equal(list.length, 1);
  assert.deepEqual([unassigned, invalid], [[], []]);
  const status = cohortStatus(list[0]);
  assert.equal(status.status, "READY");
  assert.equal(status.publishable, true);
  assert.equal(status.partiallyPublished, false);
  assert.deepEqual(status.counts, {
    offerings: 10, students: 40, enrolments: 200, published: 0, ready: 10, blocked: 0, legacyDrafts: 0,
  });
  assert.deepEqual(status.issues, []);

  const three = cohorts([1, 2, 3].map((group) =>
    offering("WEB-" + group, "WEB", "Web Development", group, range("T", group * 10 - 9, group * 10))));
  assert.deepEqual(cohortStatus(three.cohorts[0]).counts,
    { offerings: 3, students: 30, enrolments: 30, published: 0, ready: 3, blocked: 0, legacyDrafts: 0 });
});

test("separate intakes studying the same module form independent cohorts", () => {
  const { cohorts: list } = cohorts([
    offering("WEB-1", "WEB", "Web Development", 1, range("A", 1, 5, SE, "2026-01")),
    offering("WEB-2", "WEB", "Web Development", 2, range("B", 1, 5, SE, "2026-03"), "BLOCKED"),
  ]);
  assert.equal(list.length, 2);
  const january = find(list, SE, "2026-01");
  const march = find(list, SE, "2026-03");
  assert.deepEqual(january.offerings.map((item) => item.id), ["WEB-1"]);
  assert.deepEqual(march.offerings.map((item) => item.id), ["WEB-2"]);
  assert.equal(cohortStatus(january).status, "READY");
  assert.deepEqual(cohortStatus(january).issues, []);
  const blocked = cohortStatus(march);
  assert.equal(blocked.status, "BLOCKED");
  assert.equal(blocked.issues[0].code, "OFFERING_BLOCKED");
  assert.match(blocked.issues[0].message, /^WEB Web Development \(Group 2\) is not ready for publication\. .*missing/);
});

test("a mixed-intake offering blocks every affected cohort and names the module and group", () => {
  const { cohorts: list } = cohorts([
    offering("WEB-2", "CT024", "Web Development", 2, [...range("A", 1, 3, SE, "2026-01"), ...range("B", 1, 2, SE, "2026-03")]),
    offering("DB-1", "CT030", "Database Systems", 1, range("A", 1, 3, SE, "2026-01")),
  ]);
  for (const [intake, students] of [["2026-01", 3], ["2026-03", 2]] as const) {
    const status = cohortStatus(find(list, SE, intake));
    assert.equal(status.status, "BLOCKED");
    assert.equal(status.publishable, false);
    assert.equal(status.counts.students, students);
    const issue = status.issues.find((item) => item.code === "MIXED_INTAKE");
    assert.ok(issue);
    assert.equal(issue.message, "CT024 Web Development (Group 2) includes students from more than one intake "
      + "(2026-01, 2026-03). Correct the course registration before publishing the affected cohorts.");
    assert.deepEqual([issue.offeringId, issue.moduleCode, issue.groupNumber, issue.values],
      ["WEB-2", "CT024", 2, ["2026-01", "2026-03"]]);
  }
});

test("a mixed-programme offering blocks every affected cohort", () => {
  const { cohorts: list } = cohorts([
    offering("MATH-1", "CT010", "Discrete Mathematics", 1, [...range("A", 1, 2, SE), ...range("D", 1, 2, DS)]),
  ]);
  assert.equal(list.length, 2);
  for (const programme of [SE, DS]) {
    const status = cohortStatus(find(list, programme, "2026-01"));
    assert.equal(status.status, "BLOCKED");
    const issue = status.issues.find((item) => item.code === "MIXED_PROGRAMME");
    assert.match(issue!.message, /^CT010 Discrete Mathematics \(Group 1\) includes students from more than one programme \(Data Science, Software Engineering\)\./);
  }
});

test("an offering mixed on intake and programme raises both issues", () => {
  const mixed = offering("X-1", "X", "Mixed", 1, [["A1", SE, "2026-01"], ["B1", DS, "2026-03"]]);
  assert.deepEqual(offeringIssues(mixed).map((issue) => issue.code), ["MIXED_INTAKE", "MIXED_PROGRAMME"]);
  const { cohorts: list } = cohorts([mixed]);
  assert.equal(list.length, 2);
  for (const cohort of list) {
    assert.deepEqual(cohortStatus(cohort).issues.map((issue) => issue.code), ["MIXED_INTAKE", "MIXED_PROGRAMME"]);
  }
});

test("a mixed offering does not affect unrelated cohorts", () => {
  const { cohorts: list } = cohorts([
    offering("WEB-2", "WEB", "Web Development", 2, [...range("A", 1, 2, SE, "2026-01"), ...range("B", 1, 2, SE, "2026-03")]),
    offering("AI-1", "AI", "Artificial Intelligence", 1, range("C", 1, 4, DS, "2026-05")),
    offering("AI-2", "AI", "Artificial Intelligence", 2, range("E", 1, 4, SE, "2026-01"), "READY", "2026-S2"),
  ]);
  for (const cohort of [find(list, DS, "2026-05"), find(list, SE, "2026-01", "2026-S2")]) {
    const status = cohortStatus(cohort);
    assert.equal(status.status, "READY");
    assert.deepEqual(status.issues, []);
  }
});

test("offerings without enrolments are unassigned, never an empty cohort", () => {
  const { cohorts: list, unassigned } = cohorts([
    offering("EMPTY-1", "EMPTY", "No Students", 1, []),
    offering("WEB-1", "WEB", "Web Development", 1, range("A", 1, 2)),
  ]);
  assert.deepEqual(unassigned.map((item) => item.id), ["EMPTY-1"]);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].offerings.map((item) => item.id), ["WEB-1"]);
});

test("blank programme, intake or semester values block or are reported separately", () => {
  const partlyBlank = offering("WEB-1", "WEB", "Web Development", 1, [...range("A", 1, 2), ["A9", SE, "   "]]);
  const { cohorts: list, invalid } = cohorts([
    partlyBlank,
    offering("CN-1", "CN", "Computer Networks", 1, [["Z1", "", "2026-01"]]),
    offering("AI-1", "AI", "Artificial Intelligence", 1, range("A", 1, 2), "READY", "  "),
  ]);
  assert.equal(list.length, 1);
  const status = cohortStatus(list[0]);
  assert.equal(status.status, "BLOCKED");
  assert.equal(status.counts.students, 2);
  assert.match(status.issues[0].message, /^WEB Web Development \(Group 1\) includes a student without a recorded programme or intake\./);
  assert.deepEqual(invalid.map(({ offering: item, issues }) => [item.id, issues.map((issue) => issue.code)]),
    [["AI-1", ["INVALID_COHORT_VALUE"]], ["CN-1", ["INVALID_COHORT_VALUE"]]]);
  assert.match(invalid[0].issues[0].message, /has no semester/);
});

test("values are compared exactly after trimming and are never merged by case or inner spacing", () => {
  const { cohorts: list } = cohorts([
    offering("A-1", "A", "One", 1, [["S1", SE, "2026-01"]]),
    offering("A-2", "A", "One", 2, [["S2", `  ${SE} `, " 2026-01"]]),
    offering("A-3", "A", "One", 3, [["S3", SE.toLowerCase(), "2026-01"]]),
    offering("A-4", "A", "One", 4, [["S4", "Software  Engineering", "2026-01"]]),
  ]);
  assert.equal(list.length, 3);
  assert.deepEqual(find(list, SE, "2026-01").offerings.map((item) => item.id), ["A-1", "A-2"]);
  assert.equal(cohortStatus(find(list, SE, "2026-01")).counts.students, 2);
  assert.notEqual(cohortKey({ programme: "a\",\"b", intake: "c", semester: "d" }),
    cohortKey({ programme: "a", intake: "b\",\"c", semester: "d" }));
});

test("cohort status follows its offerings", () => {
  const students = range("A", 1, 4);
  const make = (states: State[]) => cohortStatus(cohorts(states.map((state, index) =>
    offering(`M${index}`, `M${index}`, `Module ${index}`, 1, students, state))).cohorts[0]);

  const published = make(["PUBLISHED", "PUBLISHED"]);
  assert.deepEqual([published.status, published.publishable, published.partiallyPublished], ["PUBLISHED", false, false]);
  assert.equal(published.counts.published, 2);

  const remaining = make(["PUBLISHED", "READY"]);
  assert.deepEqual([remaining.status, remaining.publishable, remaining.partiallyPublished], ["READY", true, true]);

  const stuck = make(["PUBLISHED", "BLOCKED"]);
  assert.deepEqual([stuck.status, stuck.publishable, stuck.partiallyPublished], ["BLOCKED", false, true]);

  const inconsistent = make(["INCONSISTENT", "READY"]);
  assert.deepEqual([inconsistent.status, inconsistent.publishable, inconsistent.partiallyPublished], ["BLOCKED", false, true]);
  assert.match(inconsistent.issues[0].message, /^M0 Module 0 \(Group 1\) has published results that need review\./);
  assert.deepEqual([inconsistent.counts.published, inconsistent.counts.blocked], [0, 1]);

  const legacy = make(["LEGACY_DRAFTS", "READY"]);
  assert.deepEqual([legacy.status, legacy.publishable], ["READY", true]);
  assert.equal(legacy.counts.legacyDrafts, 4);
});

test("a fully published cohort keeps its integrity messages but is not publishable", () => {
  const { cohorts: list } = cohorts([offering("WEB-1", "WEB", "Web Development", 1,
    [...range("A", 1, 2, SE, "2026-01"), ...range("B", 1, 2, SE, "2026-03")], "PUBLISHED")]);
  const status = cohortStatus(find(list, SE, "2026-01"));
  assert.deepEqual([status.status, status.publishable], ["PUBLISHED", false]);
  assert.equal(status.issues[0].code, "MIXED_INTAKE");
});

test("empty cohorts are never publishable or published", () => {
  const empty = cohortStatus({ programme: SE, intake: "2026-01", semester: "2026-S1", key: "k", offerings: [], issues: [] });
  assert.deepEqual([empty.status, empty.publishable, empty.partiallyPublished], ["BLOCKED", false, false]);
  assert.deepEqual(empty.issues.map((issue) => issue.code), ["EMPTY_COHORT"]);

  // Offerings whose students all belong to other cohorts still leave this one empty.
  const foreign = offering("WEB-1", "WEB", "Web Development", 1, range("B", 1, 2, DS, "2026-03"), "PUBLISHED");
  const status = cohortStatus({ programme: SE, intake: "2026-01", semester: "2026-S1", key: "k", offerings: [foreign], issues: [] });
  assert.deepEqual([status.status, status.publishable], ["BLOCKED", false]);
  assert.equal(status.counts.students, 0);
});

test("grouping output is deterministic regardless of input order", () => {
  const offerings = [
    offering("B-2", "B", "Beta", 2, range("X", 1, 2, DS, "2026-03"), "READY", "2026-S2"),
    offering("A-1", "A", "Alpha", 1, range("Y", 1, 2, SE, "2026-01"), "READY", "TEST"),
    offering("A-2", "A", "Alpha", 2, range("Z", 1, 2, SE, "2026-01"), "READY", "2025-S2"),
    offering("C-1", "C", "Gamma", 1, range("W", 1, 2, SE, "2026-01"), "READY", "2025-S2"),
    offering("E-1", "E", "Empty", 1, []),
  ];
  const shape = (list: CohortOffering[]) => {
    const grouped = groupCohorts(list);
    return [grouped.cohorts.map((cohort) => [cohort.key, cohort.offerings.map((item) => item.id)]),
      grouped.unassigned.map((item) => item.id)];
  };
  const expected = [[
    [cohortKey({ programme: DS, intake: "2026-03", semester: "2026-S2" }), ["B-2"]],
    [cohortKey({ programme: SE, intake: "2026-01", semester: "2025-S2" }), ["A-2", "C-1"]],
    [cohortKey({ programme: SE, intake: "2026-01", semester: "TEST" }), ["A-1"]],
  ], ["E-1"]];
  assert.deepEqual(shape(offerings), expected);
  assert.deepEqual(shape([...offerings].reverse()), expected);
});

test("administrator messages never mention team members", () => {
  assert.ok(seen.length > 10);
  for (const issue of seen) {
    for (const text of [issue.message, ...(issue.details ?? [])]) assert.doesNotMatch(text, /member/i);
  }
});
