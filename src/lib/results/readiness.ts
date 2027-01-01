import { Prisma, type AssessmentStatus, type ResultStatus, type StudentStatus } from "../../generated/prisma/client";
import { gradePercentage } from "./grading";
import { parseDecimal, type DecimalInput } from "./validation";

export type OfferingStatus = "BLOCKED" | "READY" | "DRAFT" | "PUBLISHED";
export type DraftOperation = "generate" | "recalculate";

export type ReadinessInput = {
  id: string;
  code: string;
  name: string;
  semester: string;
  groupNumber: number;
  enrolments: {
    id: string;
    courseId: string;
    studentId: string;
    registeredAt: Date;
    student: { status: StudentStatus };
  }[];
  assessments: {
    id: string;
    courseId: string;
    maxMark: DecimalInput;
    weight: DecimalInput;
    status: AssessmentStatus;
    updatedAt: Date;
    releasedAt: Date | null;
  }[];
  marks: {
    assessmentId: string;
    enrolmentId: string;
    score: DecimalInput | null;
    updatedAt: Date;
  }[];
  results: {
    enrolmentId: string;
    status: ResultStatus;
    finalPercentage: DecimalInput | null;
    grade: string | null;
    outcome: string | null;
    calculatedAt: Date | null;
    publishedAt: Date | null;
    publishedById: string | null;
  }[];
};

type Issue = { code: string; message: string };

// Stored drafts that will be replaced by a fresh calculation. Their calculated
// values may be outdated, but their relationships and publication fields may not.
function checkReplaceableDrafts({ results, enrolments }: ReadinessInput, issues: Issue[]) {
  const roster = new Set(enrolments.map((entry) => entry.id));
  const covered = new Set(results.map((row) => row.enrolmentId));
  if (covered.size !== results.length || results.some((row) => !roster.has(row.enrolmentId))) {
    issues.push({ code: "RESULT_ROSTER", message: "Stored draft results contain duplicates or do not belong to this module's enrolments. Check the enrolments and existing results before publishing." });
  }
  if (results.some((row) => row.status !== "DRAFT" || row.publishedAt !== null || row.publishedById !== null)) {
    issues.push({ code: "INVALID_RESULT", message: "Stored draft results have inconsistent publication details." });
  }
}

function checkResults(input: ReadinessInput, latestSource: number, issues: Issue[], replaceableDrafts: boolean) {
  const { results, enrolments } = input;
  const publishedCount = results.filter((row) => row.status === "PUBLISHED").length;
  const draftCount = results.length - publishedCount;
  if (results.length === 0) return { publishedCount, draftCount };
  if (replaceableDrafts && publishedCount === 0) {
    checkReplaceableDrafts(input, issues);
    return { publishedCount, draftCount };
  }

  const roster = new Set(enrolments.map((entry) => entry.id));
  const covered = new Set(results.map((row) => row.enrolmentId));
  if (publishedCount && draftCount) {
    issues.push({ code: "MIXED_RESULTS", message: "Published and draft results coexist. The module is locked for review." });
  }
  if (covered.size !== results.length || covered.size !== roster.size || results.some((row) => !roster.has(row.enrolmentId))) {
    issues.push({ code: "RESULT_ROSTER", message: publishedCount
      ? "Published results do not match the full enrolment roster. The module is locked for review."
      : "Draft results do not match the full enrolment roster. Check the enrolments and existing results before recalculating." });
  }

  const registrations = new Map(enrolments.map((entry) => [entry.id, entry.registeredAt]));
  if (results.some((row) => {
    const registered = registrations.get(row.enrolmentId);
    return row.status === "DRAFT" && registered && row.calculatedAt && registered > row.calculatedAt;
  })) {
    issues.push({ code: "RESULT_REGISTRATION", message: "A draft predates its own enrolment. Verify the student and enrolment history before recalculating." });
  }

  const invalid = results.some((row) => {
    const percentage = parseDecimal(row.finalPercentage);
    if (!percentage || percentage.decimalPlaces() > 2 || !row.calculatedAt) return true;
    const band = gradePercentage(percentage);
    if (!band.ok || band.value.grade !== row.grade || band.value.outcome !== row.outcome) return true;
    if (row.status === "PUBLISHED") {
      return !row.publishedAt || !row.publishedById || row.publishedAt < row.calculatedAt;
    }
    return row.status !== "DRAFT" || row.publishedAt !== null || row.publishedById !== null;
  });
  if (invalid) {
    issues.push({ code: "INVALID_RESULT", message: "Existing results have incomplete or inconsistent grades or calculation and publication details." });
  }
  // Timestamps flag known changes without recalculating or storing fingerprints.
  if (results.some((row) => row.status === "DRAFT" && row.calculatedAt && row.calculatedAt.getTime() < latestSource)) {
    issues.push({ code: "STALE_DRAFT", message: "Enrolments, assessments or marks changed after calculation. The drafts need recalculation." });
  }
  return { publishedCount, draftCount };
}

export function assessReadiness(input: ReadinessInput) {
  return evaluateReadiness(input, false);
}

// Cohort readiness: stored drafts are replaced from current validated marks, so
// only their relationships and publication fields are checked. Published rows
// keep the full checks.
export function assessReplaceableReadiness(input: ReadinessInput) {
  return evaluateReadiness(input, true);
}

function evaluateReadiness(input: ReadinessInput, replaceableDrafts: boolean) {
  const { id, code, name, semester, groupNumber, enrolments, assessments, marks } = input;
  const issues: Issue[] = [];
  const warnings: Issue[] = [];
  const roster = new Set(enrolments.map((entry) => entry.id));
  const definitions = new Map(assessments.map((item) => [item.id, item]));
  const students = new Set(enrolments.map((entry) => entry.studentId));
  let latestSource = 0;
  if (!enrolments.length) issues.push({ code: "NO_ENROLMENTS", message: "No students are enrolled in this module." });
  if (!assessments.length) issues.push({ code: "NO_ASSESSMENTS", message: "No assessments exist for this module." });
  if (roster.size !== enrolments.length || students.size !== enrolments.length || enrolments.some((entry) => entry.courseId !== id)) {
    issues.push({ code: "INVALID_ROSTER", message: "Enrolments contain duplicates or belong to another module offering." });
  }
  if (definitions.size !== assessments.length || assessments.some((item) => item.courseId !== id)) {
    issues.push({ code: "INVALID_ASSESSMENTS", message: "Assessments contain duplicates or belong to another module offering." });
  }
  const unusual = enrolments.filter((entry) => entry.student.status !== "ACTIVE").length;
  if (unusual) {
    warnings.push({ code: "ACADEMIC_STATUS", message: `Review the academic status of ${unusual} enrolled student(s). All enrolments are included.` });
  }
  for (const entry of enrolments) latestSource = Math.max(latestSource, entry.registeredAt.getTime());

  let totalWeight = new Prisma.Decimal(0);
  let releasedWeight = new Prisma.Decimal(0);
  let releasedCount = 0;
  let invalidWeight = false;
  let invalidReleasedWeight = false;
  let invalidMaximum = false;
  const maxima = new Map<string, Prisma.Decimal>();
  for (const item of assessments) {
    latestSource = Math.max(latestSource, item.updatedAt.getTime(), item.releasedAt?.getTime() ?? 0);
    const maximum = parseDecimal(item.maxMark);
    if (maximum?.gt(0)) maxima.set(item.id, maximum);
    else invalidMaximum = true;
    const released = item.status === "RELEASED";
    if (released) releasedCount++;
    const weight = parseDecimal(item.weight);
    if (!weight || weight.lte(0) || weight.gt(100)) {
      invalidWeight = true;
      if (released) invalidReleasedWeight = true;
      continue;
    }
    totalWeight = totalWeight.plus(weight);
    if (released) releasedWeight = releasedWeight.plus(weight);
  }
  if (invalidMaximum) issues.push({ code: "INVALID_MAXIMUM", message: "Every assessment must have a positive maximum mark." });
  if (invalidWeight) {
    issues.push({ code: "INVALID_WEIGHT", message: "Each assessment weight must be greater than zero and at most 100%." });
  } else if (assessments.length && !totalWeight.eq(100)) {
    const correction = totalWeight.lt(100)
      ? `An additional ${totalWeight.negated().plus(100)}% is required.`
      : `Reduce the total by ${totalWeight.minus(100)}%.`;
    issues.push({ code: "WEIGHT_TOTAL", message: `Assessment weights total ${totalWeight}%. ${correction}` });
  }
  const unreleased = assessments.length - releasedCount;
  if (unreleased) {
    issues.push({ code: "UNRELEASED", message: `${unreleased} assessment${unreleased === 1 ? " has" : "s have"} not been released.` });
  }

  // Count distinct, non-null released pairs against the full expected roster.
  const seen = new Map<string, Set<string>>();
  let missingMarkCount = releasedCount * enrolments.length;
  let inconsistent = false;
  let duplicate = false;
  let invalidScore = false;
  for (const mark of marks) {
    const item = definitions.get(mark.assessmentId);
    if (!item || item.courseId !== id || !roster.has(mark.enrolmentId)) {
      inconsistent = true;
      continue;
    }
    if (item.status !== "RELEASED") continue;
    latestSource = Math.max(latestSource, mark.updatedAt.getTime());
    const entries = seen.get(item.id) ?? new Set<string>();
    if (entries.has(mark.enrolmentId)) {
      duplicate = true;
      continue;
    }
    entries.add(mark.enrolmentId);
    seen.set(item.id, entries);
    if (mark.score == null) continue;
    missingMarkCount--;
    const score = parseDecimal(mark.score);
    const maximum = maxima.get(item.id);
    if (!score || score.lt(0) || (maximum && score.gt(maximum))) invalidScore = true;
  }
  if (inconsistent) issues.push({ code: "MARK_RELATIONSHIP", message: "Assessment marks contain inconsistent enrolment relationships." });
  if (duplicate) issues.push({ code: "DUPLICATE_MARK", message: "An assessment has multiple marks for the same enrolment." });
  if (invalidScore) issues.push({ code: "INVALID_SCORE", message: "Released scores must be numeric and between zero and the assessment maximum." });
  if (missingMarkCount) {
    issues.push({ code: "MISSING_MARKS", message: `${missingMarkCount} released assessment mark${missingMarkCount === 1 ? " is" : "s are"} missing.` });
  }

  const { publishedCount, draftCount } = checkResults(input, latestSource, issues, replaceableDrafts);
  const status: OfferingStatus = issues.length ? "BLOCKED" : publishedCount ? "PUBLISHED"
    : draftCount && !replaceableDrafts ? "DRAFT" : "READY";
  // A blocked preview may have outdated calculated fields. Only those fields
  // can be repaired, never the roster, source marks or publication details.
  const recoverable = draftCount > 0 && issues.every(({ code }) => code === "STALE_DRAFT" || code === "INVALID_RESULT")
    && input.results.every((row) => row.status === "DRAFT" && row.publishedAt === null && row.publishedById === null);
  const draftOperation: DraftOperation | null = replaceableDrafts ? null
    : status === "READY" ? "generate" : recoverable ? "recalculate" : null;
  return {
    id, code, name, semester, groupNumber, status, issues, warnings, draftOperation, latestSource,
    enrolmentCount: enrolments.length, assessmentCount: assessments.length, releasedCount,
    totalWeight: invalidWeight ? null : totalWeight.toString(),
    releasedWeight: invalidReleasedWeight ? null : releasedWeight.toString(),
    missingMarkCount, publishedCount, draftCount,
    locked: publishedCount > 0,
    canCalculate: status === "READY" || status === "DRAFT",
  };
}

export type OfferingSummary = ReturnType<typeof assessReadiness>;

export function summarizeOfferings(offerings: OfferingSummary[]) {
  const counts = { total: offerings.length, BLOCKED: 0, READY: 0, DRAFT: 0, PUBLISHED: 0 };
  for (const offering of offerings) counts[offering.status]++;
  return { counts, offerings };
}
