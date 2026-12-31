import test from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "../../src/generated/prisma/client";
import { eligibleSemesters, readStudentRecord, studentDashboard } from "../../src/lib/results/server/student";
import { actor, fixture, other } from "./student-fixture";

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
  const dashboard = studentDashboard(record);
  assert.deepEqual(dashboard.counts, { enrolled: 1, published: 1, passed: 0, failed: 1, pending: 0 });
  const result = dashboard.groups[0].modules[0].result;
  assert.equal(result?.percentage, "0.00");
  assert.equal(result?.gradePoint, 0);
  assert.equal(dashboard.canDownload, true);
  assert.doesNotMatch(JSON.stringify(record), /S001|Web Development|Assignment/);
});

test("reject anonymous, invalid roles, unlinked, disabled and inactive students", async () => {
  const f = fixture();
  for (const user of [null, { ...actor, id: "" }, { ...actor, id: "unknown" },
    { ...actor, role: "LECTURER" as const }, { ...actor, role: "ADMIN" as const }]) {
    assert.equal(await readStudentRecord(f.db, user, "page"), null);
  }
  for (const status of ["SUSPENDED", "INACTIVE", "GRADUATED"]) {
    f.profiles[0].status = status;
    assert.equal(await readStudentRecord(f.db, actor, "page"), null);
  }
  f.profiles[0].status = "ACTIVE";
  f.profiles[0].user.status = "DISABLED";
  assert.equal(await readStudentRecord(f.db, actor, "page"), null);
  f.profiles[0].user = { role: "ADMIN", status: "ACTIVE" };
  assert.equal(await readStudentRecord(f.db, actor, "page"), null);
  assert.deepEqual(f.detailReads, []);
});

test("semester options and personal totals use the full roster and published grades only", async () => {
  const record = await page();
  const all = studentDashboard(record, "all");
  assert.deepEqual(all.options, ["2024-S2", "2024-S1"]);
  assert.deepEqual(all.groups.map(g => g.semester), all.options);
  assert.deepEqual(all.counts, { enrolled: 8, published: 4, passed: 3, failed: 1, pending: 4 });
  assert.deepEqual(all.distribution.filter(d => d.count), [
    { grade: "A", count: 2 }, { grade: "B+", count: 1 }, { grade: "D", count: 1 },
  ]);
  assert.deepEqual(studentDashboard(record, "2024-S1").counts,
    { enrolled: 2, published: 2, passed: 1, failed: 1, pending: 0 });
  for (const filter of [undefined, "2024-S2", "invalid", ["all", "2024-S1"]]) {
    const latest = studentDashboard(record, filter);
    assert.equal(latest.selected, "2024-S2");
    assert.deepEqual(latest.counts, { enrolled: 6, published: 2, passed: 2, failed: 0, pending: 4 });
    assert.equal(latest.canDownload, true);
  }
});

test("no enrolments, missing results and drafts never qualify as complete or count as failures", async () => {
  const f = fixture();
  f.rows.splice(0, 4);
  const pending = studentDashboard(await page(f), "all");
  assert.deepEqual(pending.counts, { enrolled: 8, published: 0, passed: 0, failed: 0, pending: 8 });
  assert.ok(pending.distribution.every(item => item.count === 0));
  assert.equal(pending.canDownload, false);
  f.roster.length = 0;
  const empty = await page(f);
  assert.equal(studentDashboard(empty).counts.enrolled, 0);
  assert.deepEqual(eligibleSemesters(empty), []);
  empty.semesters.push({ semester: "Empty", modules: [] });
  assert.deepEqual(eligibleSemesters(empty), []);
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
    assert.deepEqual(eligibleSemesters(record), []);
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
