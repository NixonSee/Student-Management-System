import { Prisma } from "../../generated/prisma/client";
import { gradePercentage, type GradeBand } from "./grading";
import { parseDecimal, type DecimalInput, type ValidationResult } from "./validation";

export type AssessmentMark = {
  score?: DecimalInput | null;
  maxMark: DecimalInput;
  weight: DecimalInput;
};

export type CalculatedResult = GradeBand & {
  finalPercentage: Prisma.Decimal;
  // Percentage points, in the same order as the input assessments.
  contributions: Prisma.Decimal[];
};

export function calculateResult(assessments: readonly AssessmentMark[]): ValidationResult<CalculatedResult> {
  if (!Array.isArray(assessments) || assessments.length === 0) {
    return { ok: false, error: "At least one assessment is required." };
  }

  // Each Decimal(7,2) maximum can add seven digits to the common denominator.
  // Keep extra precision local so other modules retain Prisma's default settings.
  const Decimal = Prisma.Decimal.clone({ precision: 32 + 7 * assessments.length });
  let totalWeight = new Decimal(0);
  let numerator = new Decimal(0);
  let denominator = new Decimal(1);
  const contributions: Prisma.Decimal[] = [];

  for (const [index, assessment] of assessments.entries()) {
    const label = `Assessment ${index + 1}`;
    const score = parseDecimal(assessment?.score);
    const maxMark = parseDecimal(assessment?.maxMark);
    const weight = parseDecimal(assessment?.weight);

    if (!maxMark || maxMark.lte(0)) {
      return { ok: false, error: `${label}: Maximum mark must be a positive number.` };
    }
    if (!score) {
      return { ok: false, error: `${label}: A numeric score is required.` };
    }
    if (score.lt(0) || score.gt(maxMark)) {
      return { ok: false, error: `${label}: Score must be between 0 and ${maxMark}.` };
    }
    if (!weight || weight.lte(0) || weight.gt(100)) {
      return { ok: false, error: `${label}: Weight must be greater than 0 and at most 100%.` };
    }

    totalWeight = totalWeight.plus(weight);
    const weightedScore = new Decimal(score).times(weight);
    contributions.push(weightedScore.div(maxMark));

    // Add score × weight / maxMark as a fraction. Summing the individual
    // divisions could put an exact half-up boundary just below the cutoff.
    numerator = numerator.times(maxMark).plus(weightedScore.times(denominator));
    denominator = denominator.times(maxMark);
  }

  if (!totalWeight.eq(100)) {
    return { ok: false, error: `Assessment weights must total exactly 100% (received ${totalWeight}%).` };
  }

  const finalPercentage = numerator.div(denominator).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const grade = gradePercentage(finalPercentage);
  if (!grade.ok) return grade;
  return { ok: true, value: { ...grade.value, finalPercentage, contributions } };
}
