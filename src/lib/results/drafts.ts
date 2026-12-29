import type { DraftOperation, OfferingSummary, ReadinessInput } from "./readiness";
import { calculateResult } from "./result-calculation";
import { parseDecimal } from "./validation";

export class DraftError extends Error {}

export type DraftSource = Pick<ReadinessInput, "assessments" | "marks" | "results"> & {
  course: Pick<ReadinessInput, "enrolments">;
  summary: OfferingSummary;
};

// The summary and records come from the same server-side readiness check.
export function planDrafts(source: DraftSource, operation: DraftOperation, calculatedAt: Date) {
  const { summary } = source;
  if (summary.locked) throw new DraftError("This offering contains published results and is locked.");
  if (operation !== "generate" && operation !== "recalculate") throw new DraftError("Invalid draft operation.");
  if (summary.draftOperation !== operation) {
    if (!summary.draftOperation) throw new DraftError(summary.issues[0].message);
    throw new DraftError(operation === "generate"
      ? "Draft results already exist. Refresh and review them before recalculating."
      : "There are no drafts to recalculate. Refresh and review this offering.");
  }
  if (summary.latestSource > calculatedAt.getTime()) {
    throw new DraftError("The source data has a future timestamp. Check the record dates before calculating.");
  }

  return draftChanges(source, calculatedAt);
}

// Compare every enrolment in memory. Only the draft service may apply changes.
export function draftChanges(source: DraftSource, calculatedAt: Date) {
  const { course, assessments, marks, results, summary } = source;
  const scores = new Map<string, Map<string, typeof marks[number]["score"]>>();
  for (const mark of marks) {
    const row = scores.get(mark.enrolmentId) ?? new Map();
    row.set(mark.assessmentId, mark.score);
    scores.set(mark.enrolmentId, row);
  }
  const existing = new Map(results.map((row) => [row.enrolmentId, row]));
  return course.enrolments.flatMap(({ id: enrolmentId }) => {
    const row = scores.get(enrolmentId);
    const result = calculateResult(assessments.map(({ id, maxMark, weight }) => ({
      score: row?.get(id), maxMark, weight,
    })));
    if (!result.ok) throw new DraftError(result.error);
    const { finalPercentage, grade, outcome } = result.value;
    const previous = existing.get(enrolmentId);
    // Equal rounded percentages alone cannot clear a timestamp warning.
    if (previous?.calculatedAt && previous.calculatedAt <= calculatedAt
      && previous.calculatedAt.getTime() >= summary.latestSource
      && parseDecimal(previous.finalPercentage)?.eq(finalPercentage)
      && previous.grade === grade && previous.outcome === outcome) return [];
    return [{ enrolmentId, finalPercentage, grade, outcome, calculatedAt }];
  });
}
