import { Prisma } from "../../generated/prisma/client";
import { getGradeDetails, gradePercentage, gradingScale } from "./grading";
import type { OfferingSummary } from "./readiness";
import type { OfferingDetail } from "./server/service";
import { parseDecimal } from "./validation";

export function resultStatistics({ summary, enrolments }: Pick<OfferingDetail, "summary" | "enrolments">) {
  const total = enrolments.length;
  if (!total || summary.enrolmentCount !== total || summary.issues.length
    || (summary.status !== "PUBLISHED" && summary.status !== "DRAFT")) return null;

  let sum = new Prisma.Decimal(0);
  let passes = 0;
  const distribution = gradingScale.map(({ grade }) => ({ grade, count: 0 }));
  for (const student of enrolments) {
    const value = parseDecimal(student.finalPercentage);
    if (student.resultStatus !== summary.status || !value) return null;
    const band = gradePercentage(value);
    if (!band.ok || student.grade !== band.value.grade || student.outcome !== band.value.outcome) return null;
    sum = sum.plus(value);
    if (student.outcome === "PASS") passes++;
    distribution[gradingScale.indexOf(band.value)].count++;
  }
  return {
    average: sum.div(total).toFixed(2, Prisma.Decimal.ROUND_HALF_UP),
    passes, failures: total - passes,
    passRate: new Prisma.Decimal(passes).times(100).div(total).toFixed(2, Prisma.Decimal.ROUND_HALF_UP),
    distribution,
  };
}

export function readinessChecklist(summary: OfferingSummary) {
  const { enrolmentCount, assessmentCount, releasedCount, issues, draftCount, publishedCount } = summary;
  const allReleased = assessmentCount > 0 && releasedCount === assessmentCount;
  const check = (label: string, codes: string[], available = true) => {
    const problems = issues.filter((issue) => codes.includes(issue.code));
    return {
      label, messages: problems.map((issue) => issue.message),
      state: problems.length ? "Blocked" : available ? "Passed" : "Pending",
    };
  };
  return [
    check("Students enrolled", ["NO_ENROLMENTS", "INVALID_ROSTER"]),
    check("Assessments defined", ["NO_ASSESSMENTS", "INVALID_ASSESSMENTS"]),
    check("Valid maxima and weights", ["INVALID_MAXIMUM", "INVALID_WEIGHT"], assessmentCount > 0),
    check("Weights total 100%", ["WEIGHT_TOTAL"], assessmentCount > 0 && summary.totalWeight !== null),
    check("All assessments released", ["UNRELEASED"], assessmentCount > 0),
    check("All marks available", ["MISSING_MARKS"], allReleased && enrolmentCount > 0),
    check("Scores within range", ["INVALID_SCORE"], allReleased && enrolmentCount > 0
      && !summary.missingMarkCount && !issues.some((issue) => issue.code === "INVALID_MAXIMUM")),
    check("Marks match enrolments", ["MARK_RELATIONSHIP", "DUPLICATE_MARK"], allReleased && enrolmentCount > 0),
    draftCount + publishedCount
      ? check("Result records consistent", ["MIXED_RESULTS", "RESULT_ROSTER", "RESULT_REGISTRATION", "INVALID_RESULT"])
      : { label: "Result records consistent", state: "Not applicable", messages: [] },
    ...(draftCount ? [check("Draft inputs unchanged", ["STALE_DRAFT"], allReleased && !summary.missingMarkCount)] : []),
  ];
}

export function prepareReview(detail: OfferingDetail) {
  const { summary, assessments, enrolments, releasedMarks } = detail;
  const byAssessment = new Map<string, Map<string, string | null>>();
  for (const mark of releasedMarks) {
    const scores = byAssessment.get(mark.assessmentId) ?? new Map<string, string | null>();
    scores.set(mark.enrolmentId, mark.score);
    byAssessment.set(mark.assessmentId, scores);
  }
  const columns = assessments.map(({ name, maxMark, weight, status }) => ({
    name, maxMark, weight, status, complete: 0,
  }));
  const students = enrolments.map(({ id, studentNumber, name, academicStatus, finalPercentage, grade, outcome, resultStatus }) => {
    const scores = assessments.map((item, index) => {
      if (item.status !== "RELEASED") return "Unreleased";
      const raw = byAssessment.get(item.id)?.get(id);
      if (raw == null) return "Missing";
      const score = parseDecimal(raw);
      const maximum = parseDecimal(item.maxMark);
      if (!score || !maximum?.gt(0) || score.lt(0) || score.gt(maximum)) return "Invalid";
      columns[index].complete++;
      return score.toString();
    });
    const band = grade && getGradeDetails(grade);
    const gradeDetails = band && band.ok && (summary.status === "DRAFT" || summary.status === "PUBLISHED")
      ? `${band.value.gradePoint.toFixed(2)} · ${band.value.classification}` : null;
    return { studentNumber, name, academicStatus, scores, finalPercentage, grade, gradeDetails, outcome, resultStatus };
  });
  const allocated = parseDecimal(summary.totalWeight);
  const remaining = allocated?.lte(100) ? new Prisma.Decimal(100).minus(allocated).toString() : null;
  return { columns, students, remaining, statistics: resultStatistics(detail), checklist: readinessChecklist(summary) };
}

export type ModuleReview = ReturnType<typeof prepareReview>;
