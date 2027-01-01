import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { extractText } from "unpdf";
import { Prisma } from "../../src/generated/prisma/client";
import { previewOffering, previewView, type OfferingPreview } from "../../src/lib/results/preview";
import type { ReadinessInput } from "../../src/lib/results/readiness";
import { calculateResult } from "../../src/lib/results/result-calculation";
import { finalStatistics } from "../../src/lib/results/review";
import { readStudentRecord, studentResults } from "../../src/lib/results/server/student";
import { downloadTranscript } from "../../src/lib/results/server/transcript";
import { actor, fixture as studentFixture } from "./student-fixture";

const source = new Date("2026-11-10T01:00:00Z");
const calculatedAt = new Date("2026-11-11T01:00:00Z");
const later = new Date("2026-11-12T01:00:00Z");

// Assignment 30% of 100, quiz 20% of 20, final examination 50% of 100.
function offering(scores: (number | null)[][], weights = [30, 20, 50], maxima = [100, 20, 100]): ReadinessInput {
  const enrolments = scores.map((_, index) => ({
    id: "e" + (index + 1), courseId: "module", studentId: "s" + (index + 1), registeredAt: source,
    student: { status: "ACTIVE" as const },
  }));
  return {
    id: "module", code: "CT024", name: "Web Development", semester: "2026-S1", groupNumber: 1, enrolments,
    assessments: weights.map((weight, index) => ({
      id: "a" + index, courseId: "module", weight, maxMark: maxima[index], status: "RELEASED" as const,
      updatedAt: source, releasedAt: source,
    })),
    marks: enrolments.flatMap((entry, row) => scores[row].map((score, index) => ({
      assessmentId: "a" + index, enrolmentId: entry.id, score, updatedAt: source,
    }))),
    results: [],
  };
}

function drafts(input: ReadinessInput, percentage = 90, grade = "B", outcome = "FAIL") {
  input.results = input.enrolments.map((entry) => ({
    enrolmentId: entry.id, status: "DRAFT" as const, finalPercentage: percentage, grade, outcome,
    calculatedAt, publishedAt: null, publishedById: null,
  }));
  return input;
}

function published(input: ReadinessInput, percentage: number, grade: string, outcome: string) {
  input.results = input.enrolments.map((entry) => ({
    enrolmentId: entry.id, status: "PUBLISHED" as const, finalPercentage: percentage, grade, outcome,
    calculatedAt, publishedAt: later, publishedById: "admin",
  }));
  return input;
}

function available(preview: OfferingPreview) {
  assert.equal(preview.state, "AVAILABLE", preview.state === "UNAVAILABLE" ? preview.reasons.join(" ") : "");
  return preview.rows;
}

function unavailable(input: ReadinessInput, pattern: RegExp) {
  const preview = previewOffering(input);
  assert.equal(preview.state, "UNAVAILABLE");
  assert.ok(preview.reasons.some((reason) => pattern.test(reason)), preview.reasons.join(" | "));
  assert.equal("rows" in preview, false);
}

test("previews match the calculation engine, grading scale and grade points", () => {
  const scores = [[80, 16, 72], [60, 0, 64], [50, 10, 49.98], [35, 8, 30], [0, 0, 0], [100, 20, 100]];
  const input = offering(scores);
  const rows = available(previewOffering(input));
  assert.deepEqual(rows.map((row) => [row.enrolmentId, row.finalPercentage, row.grade, row.gradePoint, row.classification, row.outcome]), [
    ["e1", "76.00", "A", "3.70", "Distinction", "PASS"],
    ["e2", "50.00", "C-", "2.00", "Pass", "PASS"],
    ["e3", "49.99", "D", "1.70", "Fail (Marginal)", "FAIL"],
    ["e4", "33.50", "F+", "1.30", "Fail", "FAIL"],
    ["e5", "0.00", "F-", "0.00", "Fail", "FAIL"],
    ["e6", "100.00", "A+", "4.00", "Distinction", "PASS"],
  ]);
  for (const [index, row] of rows.entries()) {
    const check = calculateResult(input.assessments.map((item, position) => ({
      score: scores[index][position], maxMark: item.maxMark, weight: item.weight,
    })));
    assert.ok(check.ok);
    assert.equal(row.finalPercentage, check.value.finalPercentage.toFixed(2));
    assert.equal(row.grade, check.value.grade);
  }
});

test("half-up rounding is exact at grade boundaries", () => {
  const rows = available(previewOffering(offering([[49.99, 50], [79.99, 80], [39.99, 40]], [50, 50], [100, 100])));
  assert.deepEqual(rows.map((row) => [row.finalPercentage, row.grade, row.outcome]),
    [["50.00", "C-", "PASS"], ["80.00", "A+", "PASS"], ["40.00", "D", "FAIL"]]);
  const thirds = available(previewOffering(offering([[1, 1, 1], [2, 2, 2]], [33.33, 33.33, 33.34], [3, 3, 3])));
  assert.deepEqual(thirds.map((row) => row.finalPercentage), ["33.33", "66.67"]);
});

test("stale, partial and incomplete legacy drafts are replaced by current marks", () => {
  const stale = drafts(offering([[80, 16, 72], [60, 0, 64]]));
  stale.marks[0].score = 90;
  stale.marks[0].updatedAt = later;
  assert.deepEqual(available(previewOffering(stale)).map((row) => row.finalPercentage), ["79.00", "50.00"]);

  const partial = drafts(offering([[80, 16, 72], [60, 0, 64]]));
  partial.results.pop();
  partial.results[0].calculatedAt = null;
  const rows = available(previewOffering(partial));
  assert.deepEqual(rows.map((row) => row.enrolmentId), ["e1", "e2"]);
  assert.equal(JSON.stringify(rows).includes("90"), false);
});

test("incomplete or invalid marks block the preview", () => {
  const missing = offering([[80, 16, 72], [60, 0, 64]]);
  missing.marks.pop();
  unavailable(missing, /missing/);
  unavailable(offering([[80, null, 72]]), /missing/);
  unavailable(offering([[80, 21, 72]]), /between zero and the assessment maximum/);
  const unreleased = offering([[80, 16, 72]]);
  unreleased.assessments[2].status = "SUBMITTED";
  unavailable(unreleased, /not been released/);
  unavailable(offering([[80, 16, 72]], [30, 20, 40]), /total 90%/);
  unavailable(offering([]), /No students are enrolled/);
});

test("unsafe stored drafts block the preview", () => {
  const duplicate = drafts(offering([[80, 16, 72], [60, 0, 64]]));
  duplicate.results.push({ ...duplicate.results[0] });
  unavailable(duplicate, /duplicates/);
  const displaced = drafts(offering([[80, 16, 72], [60, 0, 64]]));
  displaced.results[1].enrolmentId = "other";
  unavailable(displaced, /duplicates or do not belong/);
  const stamped = drafts(offering([[80, 16, 72]]));
  stamped.results[0].publishedById = "admin";
  unavailable(stamped, /publication details/);
});

test("published results are never recalculated, even after marks change", () => {
  const full = published(offering([[80, 16, 72]]), 76, "A", "PASS");
  assert.equal(previewOffering(full).state, "NOT_APPLICABLE");
  full.marks[0].score = 10;
  full.marks[0].updatedAt = new Date("2026-12-01T00:00:00Z");
  assert.equal(previewOffering(full).state, "NOT_APPLICABLE");

  const mixed = published(offering([[80, 16, 72], [60, 0, 64]]), 76, "A", "PASS");
  mixed.results[1] = drafts(offering([[80, 16, 72], [60, 0, 64]])).results[1];
  const preview = previewOffering(mixed);
  assert.equal(preview.state, "NOT_APPLICABLE");
  assert.equal(preview.readiness.status, "BLOCKED");
  assert.deepEqual(previewView(preview), { state: "NOT_APPLICABLE" });
});

test("the preview does not change its input and is deterministic", () => {
  const input = drafts(offering([[80, 16, 72], [60, 0, 64]]));
  const copy = structuredClone(input);
  const first = previewOffering(input);
  assert.deepEqual(input, copy);
  assert.deepEqual(previewOffering(input), first);
  assert.deepEqual(Object.keys(previewView(first)).sort(), ["rows", "state"]);
});

test("statistics come from the same preview rows", () => {
  const scores = [[80, 16, 72], [94, 19, 88], [68, 14, 62], [55, 12, 51], [35, 8, 30],
    [73, 15, 77], [60, 0, 64], [50, 10, 49.98], [82, 17, 79], [63, 14, 60]];
  const rows = available(previewOffering(offering(scores)));
  const stats = finalStatistics(rows);
  assert.ok(stats);
  const total = rows.length;
  const passes = rows.filter((row) => row.outcome === "PASS").length;
  assert.equal(stats.distribution.reduce((sum, band) => sum + band.count, 0), total);
  assert.equal(stats.passes + stats.failures, total);
  assert.equal(stats.passes, passes);
  for (const band of stats.distribution) {
    assert.equal(band.count, rows.filter((row) => row.grade === band.grade).length, band.grade);
  }
  const sum = rows.reduce((value, row) => value.plus(row.finalPercentage), new Prisma.Decimal(0));
  assert.equal(stats.average, sum.div(total).toFixed(2, Prisma.Decimal.ROUND_HALF_UP));
  assert.equal(stats.passRate, new Prisma.Decimal(passes * 100).div(total).toFixed(2, Prisma.Decimal.ROUND_HALF_UP));
  assert.equal(finalStatistics([]), null);
  assert.equal(finalStatistics([{ ...rows[0], grade: "B" }]), null);
});

test("student and transcript code never imports the preview", () => {
  for (const file of ["student.ts", "transcript.ts", "transcript-pdf.ts"]) {
    const text = readFileSync(join(process.cwd(), "src/lib/results/server", file), "utf8");
    assert.doesNotMatch(text, /preview/i, file);
  }
});

test("students never see preview or draft values in results or transcripts", async () => {
  const f = studentFixture();
  // Cybersecurity (enrolment 05) has a stored draft of 96.81. Its current marks preview at 74.12.
  const preview = available(previewOffering(offering([[87.4, 61.2, 17.3]], [30, 50, 20], [100, 100, 20])));
  assert.deepEqual([preview[0].finalPercentage, preview[0].grade], ["74.12", "B+"]);
  // Even a draft row holding the preview values is never read for students.
  f.rows.push({ ...f.rows[4], enrolmentId: "06", finalPercentage: new Prisma.Decimal("74.12"), grade: "B+" });

  const record = await readStudentRecord(f.db, actor, "page");
  assert.ok(record);
  const modules = record.semesters.flatMap((group) => group.modules);
  for (const code of ["MOD-05", "MOD-06"]) assert.equal(modules.find((item) => item.code === code)?.result, null);
  for (const filter of [undefined, "2024"]) {
    const dashboard = studentResults(record, filter);
    assert.doesNotMatch(JSON.stringify(dashboard), /74\.12|96\.81|preview|DRAFT/i);
    assert.equal(dashboard.counts.pending, 4);
  }
  assert.doesNotMatch(JSON.stringify(record), /74\.12|96\.81|preview|DRAFT/i);

  const response = await downloadTranscript(f.db, actor, "2024");
  assert.equal(response.status, 200);
  const { text } = await extractText(new Uint8Array(await response.arrayBuffer()), { mergePages: true });
  assert.match(text, /2024-S1/);
  assert.doesNotMatch(text, /2024-S2|74\.12|96\.81|Cybersecurity|Preview/i);
});
