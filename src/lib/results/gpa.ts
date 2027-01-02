import { Prisma } from "../../generated/prisma/client";

// Credit-weighted grade point averages from published grade points and module credit hours.
//   GPA  = SUM(gradePoint x credits) / SUM(credits) for one fully published semester
//   CGPA = the same sum across every fully published semester up to and including that one
// Semester GPAs are never averaged. Grade points have two decimals, so sums are kept as exact
// integers (hundredths x credits) and only the final displayed values are rounded.
export type GpaModule = { credits: number | null; gradePoint: number };
export type GpaSemester = { semester: string; modules: readonly GpaModule[] };
export type SemesterStanding = {
  semester: string;
  // null when a module's credit hours are missing or invalid: no credit value is ever invented.
  credits: number | null;
  gpa: string | null;
  cumulativeCredits: number | null;
  cgpa: string | null;
};

const validCredits = (credits: number | null): credits is number =>
  typeof credits === "number" && Number.isSafeInteger(credits) && credits >= 0;

function hundredths(point: number) {
  const value = Math.round(point * 100);
  return Number.isFinite(point) && point >= 0 && point <= 4 && Math.abs(value - point * 100) < 1e-6 ? value : null;
}

function average(weighted: number, credits: number) {
  return credits > 0
    ? new Prisma.Decimal(weighted).div(credits * 100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2)
    : null;
}

// Semesters must be given oldest first and contain only fully published results. Once a semester
// has unknown credits, every later CGPA is unavailable rather than silently understated.
export function academicStanding(semesters: readonly GpaSemester[]): SemesterStanding[] {
  let total: { weighted: number; credits: number } | null = { weighted: 0, credits: 0 };
  return semesters.map(({ semester, modules }) => {
    let weighted = 0, credits = 0, known = modules.length > 0;
    for (const item of modules) {
      const point = hundredths(item.gradePoint);
      if (!validCredits(item.credits) || point === null) {
        known = false;
        break;
      }
      weighted += point * item.credits;
      credits += item.credits;
    }
    total = known && total ? { weighted: total.weighted + weighted, credits: total.credits + credits } : null;
    return {
      semester,
      credits: known ? credits : null,
      gpa: known ? average(weighted, credits) : null,
      cumulativeCredits: total?.credits ?? null,
      cgpa: total ? average(total.weighted, total.credits) : null,
    };
  });
}
