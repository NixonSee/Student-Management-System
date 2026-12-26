import { assessmentTypes, type Assessment, type AssessmentType, type AssessmentStatus } from "./types";

export type AssessmentInput = {
  name: string;
  type: string;
  maxMark: string;
  weight: string;
};

type ValidatedAssessment = Pick<Assessment, "name" | "type" | "maxMark" | "weight">;

// Use integer hundredths when comparing weight totals, avoiding floating-point drift.
export function totalWeight(assessments: Pick<Assessment, "weight">[]): number {
  return assessments.reduce((sum, item) => sum + Math.round(item.weight * 100), 0) / 100;
}

export function validateAssessment(
  input: AssessmentInput,
  existing: Pick<Assessment, "weight">[],
): { ok: true; value: ValidatedAssessment } | { ok: false; error: string } {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Enter an assessment name." };

  if (!assessmentTypes.includes(input.type as AssessmentType)) {
    return { ok: false, error: "Choose a valid assessment type." };
  }

  const decimalPattern = /^\d+(?:\.\d{1,2})?$/;
  const maxMark = Number(input.maxMark);
  if (!decimalPattern.test(input.maxMark) || maxMark <= 0 || maxMark > 99999.99) {
    return { ok: false, error: "Maximum mark must be between 0.01 and 99999.99, with up to two decimal places." };
  }

  const weight = Number(input.weight);
  if (!decimalPattern.test(input.weight) || weight <= 0 || weight > 100) {
    return { ok: false, error: "Weight must be greater than 0 and at most 100%, with up to two decimal places." };
  }

  if (Math.round(totalWeight(existing) * 100) + Math.round(weight * 100) > 10000) {
    return { ok: false, error: "The total assessment weight for this course cannot exceed 100%." };
  }

  return { ok: true, value: { name, type: input.type as AssessmentType, maxMark, weight } };
}

// A saved zero is a recorded score. Null entries are not recorded scores.
export function canManageAssessment(status: AssessmentStatus, hasRecordedScore: boolean): boolean {
  return status === "DRAFT" && !hasRecordedScore;
}
