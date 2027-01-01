import { assessReplaceableReadiness, type OfferingSummary, type ReadinessInput } from "./readiness";
import { calculateResult } from "./result-calculation";

// An administrator-only calculation from the current released marks. Nothing
// here is stored; stored draft values are never read or displayed.
export type PreviewRow = {
  enrolmentId: string;
  finalPercentage: string;
  grade: string;
  gradePoint: string;
  classification: string;
  outcome: "PASS" | "FAIL";
};

export type OfferingPreview =
  | { state: "AVAILABLE"; readiness: OfferingSummary; rows: PreviewRow[] }
  | { state: "UNAVAILABLE"; readiness: OfferingSummary; reasons: string[] }
  | { state: "NOT_APPLICABLE"; readiness: OfferingSummary };

// The review page receives only the preview itself, not the readiness internals.
export type PreviewView =
  | { state: "AVAILABLE"; rows: PreviewRow[] }
  | { state: "UNAVAILABLE"; reasons: string[] }
  | { state: "NOT_APPLICABLE" };

export function previewView(preview: OfferingPreview): PreviewView {
  if (preview.state === "AVAILABLE") return { state: "AVAILABLE", rows: preview.rows };
  if (preview.state === "UNAVAILABLE") return { state: "UNAVAILABLE", reasons: preview.reasons };
  return { state: "NOT_APPLICABLE" };
}

const failure ="The preview could not be calculated from the current marks. Review the assessment data.";

export function previewOffering(input: ReadinessInput): OfferingPreview {
  const readiness = assessReplaceableReadiness(input);
  // Published results are shown exactly as stored and never recalculated.
  if (readiness.publishedCount > 0) return { state: "NOT_APPLICABLE", readiness };
  if (readiness.status !== "READY") {
    return { state: "UNAVAILABLE", readiness, reasons: readiness.issues.map((issue) => issue.message) };
  }

  const scores = new Map<string, Map<string, ReadinessInput["marks"][number]["score"]>>();
  for (const mark of input.marks) {
    const row = scores.get(mark.enrolmentId) ?? new Map();
    row.set(mark.assessmentId, mark.score);
    scores.set(mark.enrolmentId, row);
  }
  const rows: PreviewRow[] = [];
  // Same inputs and order as stored draft calculation, so a later publication matches.
  for (const { id: enrolmentId } of input.enrolments) {
    const marks = scores.get(enrolmentId);
    const result = calculateResult(input.assessments.map(({ id, maxMark, weight }) => ({
      score: marks?.get(id), maxMark, weight,
    })));
    if (!result.ok) return { state: "UNAVAILABLE", readiness, reasons: [failure] };
    const { finalPercentage, grade, gradePoint, classification, outcome } = result.value;
    rows.push({
      enrolmentId, finalPercentage: finalPercentage.toFixed(2), grade,
      gradePoint: gradePoint.toFixed(2), classification, outcome,
    });
  }
  return { state: "AVAILABLE", readiness, rows };
}
