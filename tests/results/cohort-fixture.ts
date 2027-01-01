import assert from "node:assert/strict";
import { Prisma } from "../../src/generated/prisma/client";
import { effectiveSummary, type CohortSource, type Lecturer } from "../../src/lib/results/cohort-dashboard";
import { gradePercentage } from "../../src/lib/results/grading";
import { previewOffering, previewView } from "../../src/lib/results/preview";
import type { ReadinessInput } from "../../src/lib/results/readiness";

// Database-free semester result fixtures. Each module group has one released
// assessment worth 100%; each member's score is out of 100 (default 50).
export const source = new Date("2026-11-10T01:00:00Z");
const calculatedAt = new Date("2026-11-11T01:00:00Z");
const publishedAt = new Date("2026-11-12T01:00:00Z");
export const SE = "Software Engineering";
export const DS = "Data Science";
export const LEE: Lecturer = { id: "L1", name: "Dr Lee" };

// READY: marks complete. BLOCKED: no marks. PUBLISHED: stored published results.
// INCONSISTENT: published with broken metadata. DRAFTS: outdated legacy drafts (90, A+).
export type State = "READY" | "BLOCKED" | "PUBLISHED" | "INCONSISTENT" | "DRAFTS";
export type Member = [studentId: string, programme: string, intake: string, score?: number];
export type Options = { semester?: string; lecturers?: Lecturer[]; adjust?: (input: ReadinessInput) => void };

export function group(id: string, code: string, groupNumber: number, members: Member[], state: State = "READY",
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
  if (state === "DRAFTS") {
    input.results = enrolments.map((entry) => ({ enrolmentId: entry.id, status: "DRAFT" as const, finalPercentage: 90,
      grade: "A+", outcome: "PASS", calculatedAt, publishedAt: null, publishedById: null }));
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
    results: input.results.map(({ enrolmentId, status, finalPercentage, grade, outcome }) => ({
      id: enrolmentId + "/result", enrolmentId, status, updatedAt: calculatedAt.toISOString(), grade, outcome,
      finalPercentage: finalPercentage == null ? null : new Prisma.Decimal(finalPercentage as number).toFixed(2),
    })),
    preview: previewView(preview),
    fingerprint: JSON.stringify(input),
  };
}

export function members(prefix: string, count: number, programme = SE, intake = "2026-01", score?: number): Member[] {
  return Array.from({ length: count }, (_, index): Member => [`${prefix}${index + 1}`, programme, intake, score]);
}

// Two assessments: one released (with marks), one still submitted.
export const halfReleased = (input: ReadinessInput) => {
  input.assessments[0].weight = 20;
  input.assessments.push({ id: input.id + "/project", courseId: input.id, maxMark: 100, weight: 50, status: "SUBMITTED",
    updatedAt: source, releasedAt: null });
};
