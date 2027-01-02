import test from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "../../src/generated/prisma/client";
import { OTHER_SEMESTERS, readStudentRecord, semesterStandings, studentResults, transcriptSemesters, yearSemesters }
  from "../../src/lib/results/server/student";
import { actor, fixture, offering, other, result } from "./student-fixture";

async function page(data = fixture()) {
  const record = await readStudentRecord(data.db, actor, "page");
  assert.ok(record);
  return record;
}

test("only validated publications expose grades and released assessment details", async () => {
  const f = fixture();
  const record = await page(f);
  const [ai, , draft, missing] = record.semesters[1].modules;
  assert.equal(ai.result?.percentage, "77.90");
  assert.equal(ai.result?.grade, "A");
  assert.equal(ai.result?.gradePoint, 3.7);
  assert.equal(ai.result?.classification, "Distinction");
  assert.deepEqual(ai.result?.breakdown?.map(m => [m.score, m.maximum, m.weight, m.contribution]),
    [["83", "100", "30", "24.90"], ["76", "100", "50", "38.00"], ["15", "20", "20", "15.00"]]);
  assert.deepEqual(draft, { code: "MOD-05", name: "Cybersecurity", credits: null, result: null });
  assert.equal(missing.result, null);
  assert.deepEqual(f.detailReads, [["01", "02", "03", "04"]]);
  assert.doesNotMatch(JSON.stringify(record), /96\.81|DRAFT|Other private|private-|profile-A|account-A/);
});

test("each session sees only its enrolments and a published zero is a genuine failure", async () => {
  const { db } = fixture();
  const record = await readStudentRecord(db, other, "page");
  assert.ok(record);
  const dashboard = studentResults(record);
  assert.deepEqual(dashboard.counts, { enrolled: 1, published: 1, passed: 0, failed: 1, pending: 0 });
  const final = dashboard.groups[0].modules[0].result;
  assert.equal(final?.percentage, "0.00");
  assert.equal(final?.gradePoint, 0);
  assert.equal(dashboard.transcript.canDownload, true);
  assert.doesNotMatch(JSON.stringify(record), /S001|Web Development|Assignment/);
});

test("reject anonymous, invalid roles, unlinked, disabled, suspended and inactive students", async () => {
  const f = fixture();
  for (const user of [null, { ...actor, id: "" }, { ...actor, id: "unknown" },
    { ...actor, role: "LECTURER" as const }, { ...actor, role: "ADMIN" as const }]) {
    assert.equal(await readStudentRecord(f.db, user, "page"), null);
  }
  for (const status of ["SUSPENDED", "INACTIVE"]) {
    f.profiles[0].status = status;
    assert.equal(await readStudentRecord(f.db, actor, "page"), null);
  }
  f.profiles[0].status = "GRADUATED";
  f.profiles[0].user.status = "DISABLED";
  assert.equal(await readStudentRecord(f.db, actor, "page"), null);
  f.profiles[0].user = { role: "ADMIN", status: "ACTIVE" };
  assert.equal(await readStudentRecord(f.db, actor, "page"), null);
  assert.deepEqual(f.detailReads, []);
});

test("graduated students with enabled accounts keep their own published results", async () => {
  const f = fixture();
  f.profiles[0].status = "GRADUATED";
  const record = await page(f);
  const results = studentResults(record);
  assert.deepEqual(results.counts, { enrolled: 8, published: 4, passed: 3, failed: 1, pending: 4 });
  assert.deepEqual(results.transcript.included, ["2024-S1"]);
  assert.doesNotMatch(JSON.stringify(record), /S002|Other private/);
});

test("academic years default to the latest mapped year and group Semester 1 before Semester 2", async () => {
  const f = fixture();
  f.roster.push(offering("10", "2025-S1", "Machine Learning", 4), offering("11", " 2023-S2 ", "Statistics"));
  f.rows.push(result("10", 78, "A"));
  const record = await page(f);
  const latest = studentResults(record);
  assert.deepEqual(latest.options, ["2025", "2024", "2023"]);
  assert.equal(latest.hasOther, false);
  assert.equal(latest.selected, "2025");
  assert.deepEqual(latest.groups.map(g => [g.title, g.semester]), [["Semester 1", "2025-S1"]]);
  assert.deepEqual(latest.counts, { enrolled: 1, published: 1, passed: 1, failed: 0, pending: 0 });
  assert.deepEqual(latest.transcript, { year: 2025, included: ["2025-S1"], excluded: [], canDownload: true });

  const year = studentResults(record, "2024");
  assert.deepEqual(year.groups.map(g => [g.title, g.semester]), [["Semester 1", "2024-S1"], ["Semester 2", "2024-S2"]]);
  assert.deepEqual(year.counts, { enrolled: 8, published: 4, passed: 3, failed: 1, pending: 4 });
  assert.deepEqual(year.distribution.filter(d => d.count), [
    { grade: "A", count: 2 }, { grade: "B+", count: 1 }, { grade: "D", count: 1 },
  ]);
  // Historical partial publication stays visible; only the complete semester qualifies.
  assert.deepEqual(year.transcript, { year: 2024, included: ["2024-S1"], excluded: ["2024-S2"], canDownload: true });
  assert.deepEqual(year.groups[1].modules.map(m => m.result?.grade ?? null), ["A", "B+", null, null, null, null]);

  const pending = studentResults(record, "2023");
  assert.deepEqual(pending.groups.map(g => g.semester), ["2023-S2"]);
  assert.deepEqual(pending.transcript, { year: 2023, included: [], excluded: ["2023-S2"], canDownload: false });
});

test("manipulated or unknown year parameters fall back to the latest year and never guess", async () => {
  const record = await page();
  for (const requested of [undefined, "", "2024", " 2024 ", "2023", "2099", "24", "2024-S1", "all", "other",
    "-2024", "2024.0", "１２３４", ["2023", "2024"], "<script>"]) {
    const results = studentResults(record, requested);
    assert.equal(results.selected, "2024");
    assert.equal(results.year, 2024);
    assert.deepEqual(results.options, ["2024"]);
  }
  assert.deepEqual(yearSemesters(record, 2023), []);
  assert.deepEqual(transcriptSemesters(record, 2099), []);
});

test("unmapped semester labels stay visible under other semesters without an academic year", async () => {
  const f = fixture();
  f.roster.push(offering("10", "Summer 2024", "Field Study"), offering("11", "2024-S3", "Studio"));
  f.rows.push(result("10", 65, "B"), result("11", 70, "B+"));
  const record = await page(f);
  const results = studentResults(record);
  assert.equal(results.selected, "2024");
  assert.equal(results.hasOther, true);
  assert.deepEqual(results.groups.map(g => g.semester), ["2024-S1", "2024-S2"]);
  assert.deepEqual(results.transcript.included, ["2024-S1"]);
  const other = studentResults(record, OTHER_SEMESTERS);
  assert.equal(other.year, null);
  assert.deepEqual(other.groups.map(g => [g.title, g.semester]), [["2024-S3", "2024-S3"], ["Summer 2024", "Summer 2024"]]);
  assert.deepEqual(other.transcript, { year: null, included: [], excluded: ["2024-S3", "Summer 2024"], canDownload: false });

  f.roster.splice(0, 8);
  const onlyOther = studentResults(await page(f));
  assert.deepEqual([onlyOther.options, onlyOther.selected], [[], OTHER_SEMESTERS]);
  assert.equal(onlyOther.transcript.canDownload, false);
});

test("no enrolments, missing results and drafts never qualify as complete or count as failures", async () => {
  const f = fixture();
  f.rows.splice(0, 4);
  const pending = studentResults(await page(f), "2024");
  assert.deepEqual(pending.counts, { enrolled: 8, published: 0, passed: 0, failed: 0, pending: 8 });
  assert.ok(pending.distribution.every(item => item.count === 0));
  assert.equal(pending.transcript.canDownload, false);
  f.roster.length = 0;
  const empty = await page(f);
  const none = studentResults(empty);
  assert.deepEqual([none.options, none.selected, none.groups, none.counts.enrolled], [[], "", [], 0]);
  assert.deepEqual(transcriptSemesters(empty, 2024), []);
  empty.semesters.push({ semester: "2024-S1", modules: [] });
  assert.deepEqual(transcriptSemesters(empty, 2024), []);
  assert.deepEqual(f.detailReads, []);
});

test("invalid publication records suppress the result and disqualify its whole semester", async () => {
  for (const invalid of [{ grade: "A+" }, { outcome: "FAIL" }, { publishedById: "" }, { publishedAt: null },
    { calculatedAt: null }, { publishedAt: new Date(0) }, { calculatedAt: new Date(0) }, { finalPercentage: null },
    { finalPercentage: new Prisma.Decimal("76.001") }, { publishedAt: new Date("2999-01-01") }]) {
    const f = fixture();
    Object.assign(f.rows[0], invalid);
    const record = await page(f);
    assert.equal(record.semesters[0].modules[0].result, null);
    assert.deepEqual(transcriptSemesters(record, 2024), []);
    assert.ok(!f.detailReads[0].includes("01"));
  }
});

test("inconsistent, stale, mismatched or unreleased marks hide only the breakdown", async () => {
  for (const change of [
    (f: ReturnType<typeof fixture>) => f.marks.pop(),
    (f: ReturnType<typeof fixture>) => f.marks[0].score = new Prisma.Decimal(25),
    (f: ReturnType<typeof fixture>) => f.marks[0].assessmentId = "foreign",
    (f: ReturnType<typeof fixture>) => f.marks[0].updatedAt = new Date("2024-04-01"),
    (f: ReturnType<typeof fixture>) => f.assessments[0].status = "SUBMITTED",
  ]) {
    const f = fixture();
    change(f);
    const final = (await page(f)).semesters[1].modules[0].result;
    assert.equal(final?.percentage, "77.90");
    assert.equal(final?.breakdown, null);
  }
});

// 2024-S1: 4 credits A (3.70) + 3 credits D (1.70) = 19.90 / 7 = 2.84. 2024-S2 is only partly published.
function acrossYears() {
  const f = fixture();
  f.roster.push(offering("10", "2025-S1", "Machine Learning", 4), offering("11", "2025-S2", "Cloud Computing", 4),
    offering("12", "Summer 2024", "Field Study", 3));
  f.rows.push(result("10", 78, "A"), result("11", 25, "F", "FAIL"), result("12", 90, "A+"));
  return f;
}
const values = (standing: ReturnType<typeof studentResults>["standing"]) =>
  standing && [standing.semester, standing.credits, standing.gpa, standing.cumulativeCredits, standing.cgpa];

test("GPA and CGPA come only from fully published, mapped semesters, oldest first, across years", async () => {
  const standings = semesterStandings(await page(acrossYears()));
  assert.deepEqual([...standings.values()].map(values), [
    ["2024-S1", 7, "2.84", 7, "2.84"],
    // (19.90 + 14.80) / 11 = 3.15; then (34.70 + 4.00) / 15 = 2.58 with the published failure.
    ["2025-S1", 4, "3.70", 11, "3.15"],
    ["2025-S2", 4, "1.00", 15, "2.58"],
  ]);
  // The partly published 2024-S2 (published A and B+ plus drafts) and the unmapped Summer 2024 never count.
  assert.ok(!standings.has("2024-S2") && !standings.has("Summer 2024"));
});

test("a historical year shows its own CGPA, unaffected by later results; pending semesters have no GPA", async () => {
  const f = acrossYears();
  const record = await page(f);
  const y2024 = studentResults(record, "2024");
  assert.deepEqual(values(y2024.standing), ["2024-S1", 7, "2.84", 7, "2.84"]);
  assert.deepEqual(y2024.groups.map(g => values(g.standing)), [["2024-S1", 7, "2.84", 7, "2.84"], null]);
  const y2025 = studentResults(record, "2025");
  assert.deepEqual(values(y2025.standing), ["2025-S2", 4, "1.00", 15, "2.58"]);
  assert.deepEqual(y2025.groups.map(g => g.standing?.cgpa), ["3.15", "2.58"]);
  assert.deepEqual(values(studentResults(record).standing), values(y2025.standing));
  assert.equal(studentResults(record, OTHER_SEMESTERS).groups[0].standing, null);

  // Unpublishing 2025-S2 removes it everywhere, while 2024 is unchanged.
  f.rows.find(row => row.enrolmentId === "11")!.status = "DRAFT";
  const later = await page(f);
  assert.deepEqual(values(studentResults(later, "2025").standing), ["2025-S1", 4, "3.70", 11, "3.15"]);
  assert.deepEqual(studentResults(later, "2025").groups.map(g => g.standing?.gpa ?? null), ["3.70", null]);
  assert.deepEqual(values(studentResults(later, "2024").standing), values(y2024.standing));
});

test("no CGPA before any semester is fully published, and unknown credits are not guessed", async () => {
  const f = fixture();
  f.rows[0].status = "DRAFT";
  const none = studentResults(await page(f), "2024");
  assert.equal(none.standing, null);
  assert.ok(none.groups.every(group => group.standing === null));

  const unknown = fixture();
  unknown.roster[0].course.credits = null;
  const results = studentResults(await page(unknown), "2024");
  assert.deepEqual(values(results.standing), ["2024-S1", null, null, null, null]);
});
