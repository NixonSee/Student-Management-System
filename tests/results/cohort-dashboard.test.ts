import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "../../src/generated/prisma/client";
import { cohortKey, groupCohorts } from "../../src/lib/results/cohort";
import {
  boardParam, cohortBoard, cohortDetail, cohortHref, cohortState, cohortsHref, effectiveSummary, moduleReviewHref,
  parseBoard, readCohortFilters, readCohortKey, readReviewNav, requirements, reviewBackHref, semesterOptions, semesterScope,
  type CohortSource, type Lecturer,
} from "../../src/lib/results/cohort-dashboard";
import { gradePercentage } from "../../src/lib/results/grading";
import { previewOffering, previewView, type OfferingPreview } from "../../src/lib/results/preview";
import type { ReadinessInput } from "../../src/lib/results/readiness";

const source = new Date("2026-11-10T01:00:00Z");
const calculatedAt = new Date("2026-11-11T01:00:00Z");
const publishedAt = new Date("2026-11-12T01:00:00Z");
const SE = "Software Engineering";
const DS = "Data Science";
const LEE: Lecturer = { id: "L1", name: "Dr Lee" };

type State = "READY" | "BLOCKED" | "PUBLISHED" | "INCONSISTENT";
// Student id, programme, intake and the single assessment score (out of 100, worth 100%).
type Member = [studentId: string, programme: string, intake: string, score?: number];
type Options = { semester?: string; lecturers?: Lecturer[]; adjust?: (input: ReadinessInput) => void };

function group(id: string, code: string, groupNumber: number, members: Member[], state: State = "READY",
  { semester = "2026-S1", lecturers = [LEE], adjust }: Options = {}): CohortSource {
  const enrolments = members.map(([studentId]) => ({
    id: `${id}/${studentId}`, courseId: id, studentId, registeredAt: source, student: { status: "ACTIVE" as const },
  }));
  const input: ReadinessInput = {
    id, code, name: code + " Module", semester, groupNumber, enrolments,
    assessments: [{ id: id + "/exam", courseId: id, maxMark: 100, weight: 100, status: "RELEASED",
      updatedAt: source, releasedAt: source }],
    marks: state === "BLOCKED" ? [] : enrolments.map((entry, index) => ({
      assessmentId: id + "/exam", enrolmentId: entry.id, score: members[index][3] ?? 50, updatedAt: source,
    })),
    results: [],
  };
  if (state === "PUBLISHED" || state === "INCONSISTENT") {
    input.results = enrolments.map((entry, index) => {
      const score = members[index][3] ?? 50;
      const band = gradePercentage(score);
      assert.ok(band.ok);
      return { enrolmentId: entry.id, status: "PUBLISHED" as const, finalPercentage: score, grade: band.value.grade,
        outcome: band.value.outcome, calculatedAt, publishedAt,
        publishedById: state === "INCONSISTENT" && index === 0 ? null : "admin" };
    });
  }
  adjust?.(input);
  const preview = previewOffering(input);
  return {
    offering: {
      id, code, name: code + " Module", semester, groupNumber, summary: effectiveSummary(preview),
      students: members.map(([studentId, programme, intake]) => ({ studentId, programme, intake })),
    },
    lecturers,
    enrolments: members.map(([studentId, programme, intake]) => ({
      id: `${id}/${studentId}`, studentId, studentNumber: studentId.toUpperCase(), name: "Student " + studentId, programme, intake,
    })),
    results: input.results.map(({ enrolmentId, finalPercentage, grade, outcome }) => ({
      enrolmentId, status: "PUBLISHED" as const, grade, outcome,
      finalPercentage: new Prisma.Decimal(finalPercentage as number).toFixed(2),
    })),
    preview: previewView(preview),
  };
}

function members(prefix: string, count: number, programme = SE, intake = "2026-01", score?: number): Member[] {
  return Array.from({ length: count }, (_, index): Member => [`${prefix}${index + 1}`, programme, intake, score]);
}

// Two assessments: one released (with marks), one still submitted.
const halfReleased = (input: ReadinessInput) => {
  input.assessments[0].weight = 20;
  input.assessments.push({ id: input.id + "/project", courseId: input.id, maxMark: 100, weight: 50, status: "SUBMITTED",
    updatedAt: source, releasedAt: null });
};

const semesters = ["2026-S2", "2026-S1"];
const filters = (params: Record<string, string> = {}) => readCohortFilters({ semester: "all", size: "50", ...params }, semesters);
const S1 = { programme: SE, intake: "2026-01", semester: "2026-S1" };

function sampleSources() {
  const jan = members("a", 4);
  const s2 = { semester: "2026-S2" };
  return [
    // SE 2026-01, 2026-S1: fully published across two groups.
    group("WEB-1", "WEB", 1, jan.slice(0, 2), "PUBLISHED"), group("WEB-2", "WEB", 2, jan.slice(2), "PUBLISHED"),
    // SE 2026-01, 2026-S2: partially published and ready.
    group("AI-1", "AI", 1, jan, "PUBLISHED", s2), group("DA-1", "DA", 1, jan, "READY", s2),
    // DS 2026-03, 2026-S2: blocked (missing marks).
    group("AI-2", "AI", 2, members("d", 3, DS, "2026-03"), "BLOCKED", s2),
    // SE 2026-05, 2026-S2: ready.
    group("DB-1", "DB", 1, members("m", 2, SE, "2026-05"), "READY", s2),
  ];
}

test("filters ignore unknown values and clamp paging", () => {
  assert.deepEqual(readCohortFilters({ semester: "2099-S1", status: "DRAFT", page: "-2", size: "7", q: "  a   b " }, semesters),
    { semester: "2026-S2", q: "a b", programme: "", intake: "", status: "", page: 1, size: 10 });
  assert.equal(readCohortFilters({ semester: "all", status: "PARTIAL" }, semesters).status, "PARTIAL");
  assert.equal(readCohortFilters({ programme: "x".repeat(201) }, semesters).programme, "");
  assert.equal(readCohortFilters({}, []).semester, "all");
});

test("links round-trip free text and never use a browser-supplied destination", () => {
  const key = { programme: `Software & Data "Eng"/ML`, intake: "2026-01 ", semester: "2026-S2" };
  const url = new URL(cohortHref(key), "http://localhost");
  assert.equal(url.pathname, "/admin/results/cohort");
  assert.deepEqual(readCohortKey(Object.fromEntries(url.searchParams)), { ...key, intake: "2026-01" });
  assert.equal(moduleReviewHref("a/b?c", key).startsWith("/admin/results/a%2Fb%3Fc?programme="), true);
  assert.equal(cohortsHref({ semester: "2026-S2", q: "A & B", status: "READY", page: 2, size: 25 }),
    "/admin/results?semester=2026-S2&q=A+%26+B&status=READY&size=25&page=2");
  assert.equal(reviewBackHref({ programme: SE, intake: "2026-01" }), null);
  assert.deepEqual(reviewBackHref({ ...key, returnTo: "https://example.invalid" }), {
    href: cohortHref({ ...key, intake: "2026-01" }), label: "Semester Review", board: "/admin/results?semester=2026-S2",
  });
});

test("the Examination Results state survives Semester Review and module review round trips", () => {
  const state = { semester: "2026-S2", q: "a & b", programme: DS, intake: "2026-03", status: "BLOCKED" as const, page: 3, size: 25 };
  const board = boardParam(state);
  assert.deepEqual(parseBoard(board), state);
  const review = new URL(cohortHref(S1, { tab: "students", board }), "http://localhost");
  const params = Object.fromEntries(review.searchParams);
  assert.deepEqual(readCohortKey(params), S1);
  assert.deepEqual(readReviewNav(params), { tab: "students", board });
  const moduleUrl = new URL(moduleReviewHref("DA-1", S1, readReviewNav(params)), "http://localhost");
  const back = reviewBackHref(Object.fromEntries(moduleUrl.searchParams));
  assert.ok(back);
  assert.equal(back.href, review.pathname + review.search);
  assert.equal(back.board, cohortsHref(state));
  // Tampered state is re-validated: unknown keys, external URLs and bad values are dropped.
  assert.deepEqual(parseBoard("status=DRAFT&page=-1&size=7&next=https://example.invalid&q=" + "x".repeat(300)), {});
  assert.equal(readReviewNav({ tab: "admin", board: "https://example.invalid" }).tab, "progress");
  assert.equal(cohortsHref(parseBoard("https://example.invalid/?semester=x")), "/admin/results");
});

test("semester options and scope use the same trimmed labels as cohort keys", () => {
  const courses = [
    { id: "1", semester: " 2026-S2 " }, { id: "2", semester: "2026-S2" }, { id: "3", semester: "2026-S1" },
    { id: "4", semester: "DEMO" }, { id: "5", semester: "  " }, { id: "6", semester: "2025-S2" },
  ];
  assert.deepEqual(semesterOptions(courses), ["2026-S2", "2026-S1", "2025-S2", "DEMO"]);
  assert.deepEqual(semesterScope(courses, "2026-S2"), ["1", "2", "5"]);
  assert.deepEqual(semesterScope(courses, "all"), ["1", "2", "3", "4", "5", "6"]);
});

test("semester filtering keeps exactly the same membership as grouping everything", () => {
  const all = [
    ...sampleSources(),
    group("PAD-1", "PAD", 1, members("a", 2), "READY", { semester: "  2026-S2 " }),
    group("PAD-2", "PAD", 2, [["z1", SE, " 2026-01 "]], "READY", { semester: "2026-S2\t" }),
    group("MIX-1", "MIX", 1, [["a1", SE, "2026-01"], ["x1", SE, "2026-09"]], "READY", { semester: " 2026-S2" }),
    group("BLANK-1", "BLANK", 1, members("a", 1), "READY", { semester: "   " }),
  ];
  const courses = all.map(({ offering }) => ({ id: offering.id, semester: offering.semester }));
  const shape = (sources: CohortSource[], semester: string) => {
    const byId = new Map(sources.map((item) => [item.offering.id, item]));
    return groupCohorts(sources.map((item) => item.offering)).cohorts.filter((cohort) => cohort.semester === semester)
      .map((cohort) => ({ key: cohort.key, offerings: cohort.offerings.map((item) => item.id), issues: cohort.issues,
        state: cohortState(cohort, byId) }));
  };
  for (const semester of ["2026-S2", "2026-S1"]) {
    const scope = new Set(semesterScope(courses, semester));
    const scoped = all.filter(({ offering }) => scope.has(offering.id));
    assert.deepEqual(shape(scoped, semester), shape(all, semester), semester);
  }
  const s2 = shape(all, "2026-S2").find((cohort) => cohort.key === cohortKey({ programme: SE, intake: "2026-01", semester: "2026-S2" }));
  assert.deepEqual(s2?.offerings, ["AI-1", "DA-1", "MIX-1", "PAD-1", "PAD-2"]);
  assert.deepEqual(cohortBoard(all, filters({ semester: "2026-S2" }), semesters).invalid.map((item) => item.id), ["BLANK-1"]);
});

test("the board shows students, module progress, status and a contextual action", () => {
  const board = cohortBoard(sampleSources(), filters(), semesters);
  assert.deepEqual(board.counts, { total: 4, READY: 2, BLOCKED: 1, PUBLISHED: 1, PARTIAL: 1 });
  assert.deepEqual(board.rows.map((row) => [row.programme, row.intake, row.semester, row.students, row.enrolments,
    `${row.progress.done}/${row.progress.total}`, row.status, row.partiallyPublished, row.action.label]), [
    [DS, "2026-03", "2026-S2", 3, 3, "0/1", "BLOCKED", false, "View issues"],
    [SE, "2026-01", "2026-S1", 4, 4, "2/2", "PUBLISHED", false, "View published results"],
    [SE, "2026-01", "2026-S2", 4, 8, "2/2", "READY", true, "Review results"],
    [SE, "2026-05", "2026-S2", 2, 2, "1/1", "READY", false, "Review results"],
  ]);
  const [blocked, published] = board.rows;
  assert.deepEqual(readReviewNav(Object.fromEntries(new URL(blocked.action.href, "http://x").searchParams)).tab, "progress");
  assert.deepEqual(readReviewNav(Object.fromEntries(new URL(published.action.href, "http://x").searchParams)),
    { tab: "students", board: "semester=all&size=50" });
  assert.deepEqual(board.rows[1].period, { label: "2026-S1", year: 2026, term: 1 });
  const partial = cohortBoard(sampleSources(), filters({ status: "PARTIAL" }), semesters);
  assert.deepEqual(partial.rows.map((row) => row.key), [cohortKey({ programme: SE, intake: "2026-01", semester: "2026-S2" })]);
  assert.deepEqual(partial.counts, board.counts);
});

test("module progress counts ready and consistently published groups only", () => {
  // The demonstration shape: 2 published, 1 ready, 3 blocked gives 3/6.
  const s2 = { semester: "2026-S2" };
  const students = members("a", 3);
  const demo = [
    group("DEV", "DEV", 1, students, "BLOCKED", s2), group("SE", "SE", 2, students, "BLOCKED", s2),
    group("DB", "DB", 1, students, "BLOCKED", s2), group("AI", "AI", 1, students, "PUBLISHED", s2),
    group("CYB", "CYB", 1, students, "READY", s2), group("DA", "DA", 1, students, "PUBLISHED", s2),
  ];
  const [row] = cohortBoard(demo, filters(), semesters).rows;
  assert.deepEqual([row.progress, row.status, row.partiallyPublished], [{ done: 3, total: 6 }, "BLOCKED", true]);
  const detail = cohortDetail(demo, { ...S1, semester: "2026-S2" })!;
  assert.deepEqual([detail.progress, detail.counts.published, detail.counts.ready, detail.counts.blocked], [{ done: 3, total: 6 }, 2, 1, 3]);
  // An inconsistent published group is not counted as published or ready.
  const odd = cohortBoard([group("X", "X", 1, students, "INCONSISTENT"), group("Y", "Y", 1, students)], filters(), semesters);
  assert.deepEqual([odd.rows[0].progress, odd.rows[0].status], [{ done: 1, total: 2 }, "BLOCKED"]);
});

test("filters, search and paging only select rows; membership and readiness never change", () => {
  const sources = sampleSources();
  // Rows must match apart from the action link, which carries each board's own state.
  const strip = (row: ReturnType<typeof cohortBoard>["rows"][number]) => {
    const { action, ...rest } = row;
    void action;
    return rest;
  };
  const full = new Map(cohortBoard(sources, filters(), semesters).rows.map((row) => [row.key, strip(row)]));
  const cases: Record<string, string>[] = [{ programme: DS }, { intake: "2026-05" }, { q: "db" }, { q: "2026-03" },
    { q: "ai", status: "BLOCKED" }, { programme: "Unknown" }, { status: "PUBLISHED" }, { size: "10", page: "9" }];
  for (const params of cases) {
    const board = cohortBoard(sources, filters(params), semesters);
    for (const row of board.rows) {
      assert.deepEqual(strip(row), full.get(row.key), JSON.stringify(params));
      // Every action link carries the exact current filters back.
      const nav = readReviewNav(Object.fromEntries(new URL(row.action.href, "http://x").searchParams));
      assert.equal(cohortsHref(parseBoard(nav.board)), cohortsHref(board.filters));
    }
  }
  assert.deepEqual(cohortBoard(sources, filters({ q: "db" }), semesters).rows.map((row) => row.intake), ["2026-05"]);
  assert.equal(cohortBoard(sources, filters({ programme: "Unknown" }), semesters).filters.programme, "");
  assert.equal(cohortBoard(sources, filters({ size: "10", page: "9" }), semesters).filters.page, 1);
});

test("registration issues list each module group once with every affected semester result", () => {
  const sources = [
    group("WEB-2", "CT024", 2, [...members("a", 2, SE, "2026-01"), ...members("b", 2, SE, "2026-03")]),
    group("MATH-1", "CT010", 1, [...members("a", 2, SE, "2026-01"), ...members("c", 1, DS, "2026-01")]),
    group("DB-1", "CT030", 1, members("a", 2)),
    group("EMPTY-1", "CT099", 1, []),
    group("NOINTAKE-1", "CT050", 1, [["q1", SE, ""]]),
  ];
  const board = cohortBoard(sources, filters(), semesters);
  assert.deepEqual(board.registrationIssues.map((issue) => [issue.moduleCode, issue.groupNumber, issue.code, issue.cohorts.length]), [
    ["CT010", 1, "MIXED_PROGRAMME", 2], ["CT024", 2, "MIXED_INTAKE", 2],
  ]);
  assert.match(board.registrationIssues[1].message, /Correct the course registration before publishing the affected cohorts\./);
  assert.equal(board.registrationIssues[1].href, "/admin/results/WEB-2");
  assert.deepEqual(board.unassigned.map((item) => item.id), ["EMPTY-1"]);
  assert.deepEqual(board.invalid.map((item) => [item.id, item.messages.length]), [["NOINTAKE-1", 1]]);
  assert.deepEqual(board.rows.map((row) => row.status), ["BLOCKED", "BLOCKED", "BLOCKED"]);
});

test("a preview failure can never make a module or semester look ready", () => {
  const ready = group("DB-1", "DB", 1, members("a", 2));
  assert.equal(ready.offering.summary.status, "READY");
  const failed: OfferingPreview = { state: "UNAVAILABLE", readiness: ready.offering.summary,
    reasons: ["The preview could not be calculated."] };
  const summary = effectiveSummary(failed);
  assert.equal(summary.status, "BLOCKED");
  assert.deepEqual(summary.issues.map((issue) => issue.code), ["PREVIEW_UNAVAILABLE"]);

  // Even a summary left as READY is blocked when its preview is missing.
  const forged: CohortSource = { ...ready, preview: { state: "UNAVAILABLE", reasons: ["Unavailable."] } };
  const [row] = cohortBoard([forged], filters(), semesters).rows;
  assert.deepEqual([row.status, row.progress], ["BLOCKED", { done: 0, total: 1 }]);
  const detail = cohortDetail([forged], S1)!;
  assert.deepEqual([detail.status, detail.publishable, detail.groups[0].status], ["BLOCKED", false, "BLOCKED"]);
  assert.deepEqual(detail.groups[0].requirements, [{ owner: "REVIEW", text: "Review the result preview" }]);
  assert.equal(detail.message, "Publication is blocked: 1 module group needs administrator review.");
});

test("requirements are consolidated, owned and never repeat", () => {
  const blocked = group("SE-2", "SE", 2, members("a", 3), "READY", { adjust: halfReleased }).offering.summary;
  assert.deepEqual(requirements(blocked), [
    { owner: "LECTURER", text: "Complete assessment weights (70% of 100% allocated)" },
    { owner: "LECTURER", text: "Release 1 assessment" },
  ]);
  const missing = group("DB-1", "DB", 1, members("a", 3), "BLOCKED").offering.summary;
  assert.deepEqual(requirements(missing), [{ owner: "LECTURER", text: "Enter 3 missing marks" }]);
  const unknown = { ...missing, issues: [...missing.issues, { code: "SOMETHING_NEW", message: "A new check failed." },
    { code: "MISSING_MARKS", message: "duplicate" }] };
  assert.deepEqual(requirements(unknown).map((item) => [item.owner, item.text]),
    [["LECTURER", "Enter 3 missing marks"], ["REVIEW", "A new check failed."]]);
  const published = group("AI-1", "AI", 1, members("a", 2), "INCONSISTENT").offering.summary;
  assert.deepEqual(requirements(published), [{ owner: "REVIEW", text: "Review published result records" }]);
  const mixed = requirements(missing, [{ code: "MIXED_INTAKE", message: "x", offeringId: "DB-1" },
    { code: "MIXED_PROGRAMME", message: "y", offeringId: "DB-1" }]);
  assert.deepEqual(mixed.filter((item) => item.owner === "REGISTRATION").map((item) => item.text), [
    "Separate students from different intakes into their own module groups",
    "Separate students from different programmes into their own module groups",
  ]);
});

test("release progress and marking completeness are reported separately", () => {
  const detail = cohortDetail([
    group("DEV", "DEV", 1, members("a", 3), "READY", { adjust: (input) => {
      input.assessments[0].status = "SUBMITTED"; input.assessments[0].releasedAt = null; } }),
    group("SE", "SE", 1, members("a", 3), "READY", { adjust: halfReleased }),
    group("DB", "DB", 1, members("a", 3), "READY", { adjust: (input) => { input.marks.pop(); } }),
    group("AI", "AI", 1, members("a", 3)),
  ], S1)!;
  const shape = (id: string) => {
    const item = detail.groups.find((entry) => entry.id === id)!;
    return [item.releasedCount, item.assessmentCount, item.releasePending, item.marksEntered, item.marksExpected];
  };
  // Nothing released: no marks are expected yet, so none are reported missing.
  assert.deepEqual(shape("DEV"), [0, 1, true, 0, 0]);
  assert.deepEqual(shape("SE"), [1, 2, true, 3, 3]);
  assert.deepEqual(shape("DB"), [1, 1, false, 2, 3]);
  assert.deepEqual(shape("AI"), [1, 1, false, 3, 3]);
});

test("outstanding work is grouped by lecturer ID, separate from registration corrections", () => {
  const twinA = { id: "L7", name: "Dr Tan" };
  const twinB = { id: "L8", name: "Dr Tan" };
  const detail = cohortDetail([
    group("DEV", "DEV", 1, members("a", 2), "BLOCKED", { lecturers: [twinA] }),
    group("SE", "SE", 1, members("a", 2), "BLOCKED", { lecturers: [twinB, LEE] }),
    group("DB", "DB", 1, members("a", 2), "BLOCKED", { lecturers: [] }),
    group("MIX", "MIX", 1, [...members("a", 2), ["z1", SE, "2026-09"]], "READY", { lecturers: [twinA] }),
  ], S1)!;
  assert.deepEqual(detail.outstanding.lecturers.map((person) => [person.id, person.name, person.groups.map((item) => item.id)]), [
    ["L1", "Dr Lee", ["SE"]], ["L7", "Dr Tan", ["DEV"]], ["L8", "Dr Tan", ["SE"]], [null, "Unassigned lecturer", ["DB"]],
  ]);
  // The mixed group's correction belongs to registration, not to its lecturer.
  assert.deepEqual(detail.outstanding.registration.map((item) => [item.id, item.requirements]),
    [["MIX", ["Separate students from different intakes into their own module groups"]]]);
  assert.ok(!detail.outstanding.lecturers.some((person) => person.groups.some((item) => item.id === "MIX")));
  assert.equal(detail.message,
    "Publication is blocked: 3 module groups have outstanding lecturer requirements; 1 module group needs a registration correction.");
});

test("the semester review lists groups, readiness and student results", () => {
  const jan = members("a", 4);
  const sources = [
    group("DA-1", "DA", 1, jan.slice(0, 2).map(([id, p, i]): Member => [id, p, i, 80])),
    group("DA-2", "DA", 2, jan.slice(2).map(([id, p, i]): Member => [id, p, i, 40])),
    group("AI-1", "AI", 1, jan, "PUBLISHED"),
  ];
  const nav = { tab: "students" as const, board: "semester=2026-S1&page=2" };
  const detail = cohortDetail(sources, { programme: ` ${SE} `, intake: "2026-01", semester: "2026-S1 " }, nav);
  assert.ok(detail);
  assert.deepEqual([detail.status, detail.publishable, detail.partiallyPublished], ["READY", true, true]);
  assert.equal(detail.message, "All remaining modules meet the requirements for publication.");
  assert.deepEqual(detail.progress, { done: 3, total: 3 });
  assert.deepEqual(detail.groups.map((item) => [item.id, item.cohortStudents, item.status, item.requirements.length]),
    [["AI-1", 4, "PUBLISHED", 0], ["DA-1", 2, "READY", 0], ["DA-2", 2, "READY", 0]]);
  assert.deepEqual(detail.groups[1].lecturers, [LEE]);
  assert.equal(detail.groups[1].href, moduleReviewHref("DA-1", S1, nav));
  assert.equal(detail.links.board, "/admin/results?semester=2026-S1&page=2");
  assert.deepEqual(detail.outstanding, { lecturers: [], registration: [], review: [] });
  assert.deepEqual(detail.rows.map((row) => [row.studentNumber, ...row.cells.map((cell) =>
    cell.state === "PREVIEW" || cell.state === "PUBLISHED" ? `${cell.state}:${cell.percentage}` : cell.state)]), [
    ["A1", "PUBLISHED:50.00", "PREVIEW:80.00"], ["A2", "PUBLISHED:50.00", "PREVIEW:80.00"],
    ["A3", "PUBLISHED:50.00", "PREVIEW:40.00"], ["A4", "PUBLISHED:50.00", "PREVIEW:40.00"],
  ]);
  assert.equal(cohortDetail(sources, { ...S1, intake: "2026-02" }), null);
});

test("column statistics aggregate every group's student results, never group averages", () => {
  // Group 1: two students at 80; group 2: one student at 20. Averaging averages would give 50.00.
  const sources = [
    group("DA-1", "DA", 1, [["a1", SE, "2026-01", 80], ["a2", SE, "2026-01", 80]]),
    group("DA-2", "DA", 2, [["a3", SE, "2026-01", 20]]),
    group("AI-1", "AI", 1, [["a1", SE, "2026-01", 90], ["a2", SE, "2026-01", 70]], "PUBLISHED"),
    group("AI-2", "AI", 2, [["a3", SE, "2026-01", 30]], "PUBLISHED"),
  ];
  const detail = cohortDetail(sources, S1)!;
  const column = (code: string) => detail.columns.find((item) => item.code === code)!;
  const da = column("DA").statistics;
  assert.ok(da.state === "PREVIEW");
  assert.deepEqual([da.statistics.average, da.statistics.passRate, da.statistics.passes, da.statistics.failures],
    ["60.00", "66.67", 2, 1]);
  assert.equal(da.statistics.distribution.reduce((sum, band) => sum + band.count, 0), 3);
  const ai = column("AI").statistics;
  assert.ok(ai.state === "PUBLISHED");
  assert.deepEqual([ai.statistics.average, ai.statistics.passes], ["63.33", 2]);
  assert.equal(column("DA").groups, 2);

  // Mixed published and preview groups, duplicate students and unavailable groups are suppressed.
  const suppressed = cohortDetail([
    group("CN-1", "CN", 1, members("a", 2), "PUBLISHED"), group("CN-2", "CN", 2, [["a3", SE, "2026-01"]]),
    group("WEB-1", "WEB", 1, members("a", 1)), group("WEB-2", "WEB", 2, members("a", 1)),
    group("DB-1", "DB", 1, members("a", 1)), group("DB-2", "DB", 2, [["a2", SE, "2026-01"]], "BLOCKED"),
  ], S1)!;
  assert.deepEqual(suppressed.columns.map((item) => [item.code, item.statistics.state]),
    [["CN", "UNAVAILABLE"], ["DB", "UNAVAILABLE"], ["WEB", "UNAVAILABLE"]]);
});

test("blocked, unavailable, missing and duplicate module results are shown as such", () => {
  const detail = cohortDetail([
    group("DB-1", "DB", 1, members("a", 2), "BLOCKED"),
    group("WEB-1", "WEB", 1, members("a", 1)), group("WEB-2", "WEB", 2, members("a", 1)),
    group("CN-1", "CN", 1, members("a", 2).slice(1)),
  ], S1)!;
  assert.deepEqual([detail.status, detail.publishable], ["BLOCKED", false]);
  const db = detail.groups.find((item) => item.id === "DB-1")!;
  assert.deepEqual([db.marksEntered, db.marksExpected, db.status], [0, 2, "BLOCKED"]);
  assert.deepEqual(detail.rows.map((row) => row.cells.map((cell) => cell.state)), [
    ["NOT_ENROLLED", "UNAVAILABLE", "MULTIPLE"], ["PREVIEW", "UNAVAILABLE", "NOT_ENROLLED"],
  ]);
});

test("mixed-intake and mixed-programme groups never leak another cohort's students or statistics", () => {
  const mixed = [...members("a", 2, SE, "2026-01", 90), ...members("b", 2, SE, "2026-03", 10)];
  const sources = [
    group("WEB-2", "WEB", 2, mixed),
    group("CN-1", "CN", 1, [...members("a", 2, SE, "2026-01", 70), ...members("d", 1, DS, "2026-01", 5)], "PUBLISHED"),
    group("DB-1", "DB", 1, members("a", 2, SE, "2026-01", 60)),
  ];
  // A fully published semester result stays Published under 9C's published-record rule, but is never publishable.
  for (const [programme, intake, own, other, status] of [[SE, "2026-01", "A", "B", "BLOCKED"],
    [SE, "2026-03", "B", "A", "BLOCKED"], [DS, "2026-01", "D", "A", "PUBLISHED"]]) {
    const detail = cohortDetail(sources, { programme, intake, semester: "2026-S1" });
    assert.ok(detail, intake);
    assert.deepEqual([detail.status, detail.publishable], [status, false], `${programme} ${intake}`);
    assert.ok(detail.issues.some((issue) => issue.code === "MIXED_INTAKE" || issue.code === "MIXED_PROGRAMME"));
    assert.ok(detail.rows.length > 0 && detail.rows.every((row) => row.studentNumber.startsWith(own)));
    assert.equal(JSON.stringify(detail.rows).includes(`"${other}1"`), false);
    for (const item of detail.columns) {
      const mixedGroup = detail.groups.some((entry) => entry.code === item.code && entry.mixed);
      if (mixedGroup) assert.equal(item.statistics.state, "WITHHELD", item.code);
    }
  }
  const jan = cohortDetail(sources, S1)!;
  assert.equal(jan.counts.students, 2);
  assert.deepEqual(jan.groups.map((item) => [item.id, item.cohortStudents, item.enrolled, item.mixed]),
    [["CN-1", 2, 3, true], ["DB-1", 2, 2, false], ["WEB-2", 2, 4, true]]);
  assert.deepEqual(jan.columns.map((item) => [item.code, item.statistics.state]),
    [["CN", "WITHHELD"], ["DB", "PREVIEW"], ["WEB", "WITHHELD"]]);
  // Published records remain visible as stored; unpublished previews in a mixed group are withheld.
  assert.deepEqual(jan.rows.map((row) => row.cells.map((cell) => cell.state)),
    [["PUBLISHED", "PREVIEW", "WITHHELD"], ["PUBLISHED", "PREVIEW", "WITHHELD"]]);
  assert.doesNotMatch(JSON.stringify(jan), /"10\.00"|"5\.00"|Student b1|Student d1/);
  // Registration corrections are not assigned to the lecturer of the mixed groups.
  assert.deepEqual(jan.outstanding.lecturers, []);
  assert.deepEqual(jan.outstanding.registration.map((item) => item.id).sort(), ["CN-1", "WEB-2"]);
});

test("a student without an intake is excluded from cohort statistics without hiding the group", () => {
  const sources = [group("DB-1", "DB", 1, [...members("a", 2, SE, "2026-01", 80), ["q1", SE, "  ", 0]])];
  const detail = cohortDetail(sources, S1)!;
  assert.equal(detail.status, "BLOCKED");
  const [db] = detail.groups;
  assert.deepEqual([db.cohortStudents, db.enrolled, db.mixed], [2, 3, false]);
  const [column] = detail.columns;
  assert.equal(column.statistics.state === "PREVIEW" && column.statistics.statistics.average, "80.00");
  assert.equal(detail.rows.length, 2);
  assert.deepEqual(detail.outstanding.registration.map((item) => item.requirements),
    [["Complete missing programme or intake details"]]);
});

test("administrator messages never mention team members", () => {
  const board = cohortBoard([
    ...sampleSources(), group("MIX-1", "MIX", 1, [["a1", SE, "2026-01"], ["x1", DS, "2026-09"]]),
    group("NOINTAKE-1", "CT050", 1, [["q1", SE, ""]]), group("EMPTY-1", "CT099", 1, []),
  ], filters(), semesters);
  assert.doesNotMatch(JSON.stringify(board), /member/i);
  for (const row of board.rows) {
    const [programme, intake, semester] = JSON.parse(row.key) as string[];
    assert.doesNotMatch(JSON.stringify(cohortDetail(sampleSources(), { programme, intake, semester })), /member/i);
  }
});
