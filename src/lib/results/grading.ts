import { parseDecimal, type DecimalInput, type ValidationResult } from "./validation";

// Highest minimum first. The same bands describe both calculated and stored grades.
export const gradingScale = [
  { minimum: 80, grade: "A+", gradePoint: 4.00, classification: "Distinction", outcome: "PASS" },
  { minimum: 75, grade: "A",  gradePoint: 3.70, classification: "Distinction", outcome: "PASS" },
  { minimum: 70, grade: "B+", gradePoint: 3.30, classification: "Credit", outcome: "PASS" },
  { minimum: 65, grade: "B",  gradePoint: 3.00, classification: "Credit", outcome: "PASS" },
  { minimum: 60, grade: "C+", gradePoint: 2.70, classification: "Pass", outcome: "PASS" },
  { minimum: 55, grade: "C",  gradePoint: 2.30, classification: "Pass", outcome: "PASS" },
  { minimum: 50, grade: "C-", gradePoint: 2.00, classification: "Pass", outcome: "PASS" },
  { minimum: 40, grade: "D",  gradePoint: 1.70, classification: "Fail (Marginal)", outcome: "FAIL" },
  { minimum: 30, grade: "F+", gradePoint: 1.30, classification: "Fail", outcome: "FAIL" },
  { minimum: 20, grade: "F",  gradePoint: 1.00, classification: "Fail", outcome: "FAIL" },
  { minimum: 0,  grade: "F-", gradePoint: 0.00, classification: "Fail", outcome: "FAIL" },
] as const;

export type GradeBand = (typeof gradingScale)[number];

export function getGradeDetails(grade: string): ValidationResult<GradeBand> {
  const band = gradingScale.find((item) => item.grade === grade);
  return band
    ? { ok: true, value: band }
    : { ok: false, error: "Unsupported letter grade." };
}

// The calculation engine rounds the combined percentage before this lookup.
export function gradePercentage(percentage: DecimalInput): ValidationResult<GradeBand> {
  const value = parseDecimal(percentage);
  if (!value || value.lt(0) || value.gt(100)) {
    return { ok: false, error: "Final percentage must be between 0 and 100." };
  }
  const band = gradingScale.find((item) => value.gte(item.minimum));
  return band
    ? { ok: true, value: band }
    : { ok: false, error: "No grade matches this percentage." };
}
