import { compareSemesters } from "./academic-period";
import type { OfferingSummary } from "./readiness";

// A cohort-semester is Programme + Intake + Semester. Membership is derived from
// registered enrolments; this module never reads or writes the database.
export type CohortStudent = { studentId: string; programme: string; intake: string };
export type CohortOffering = {
  id: string;
  code: string;
  name: string;
  semester: string;
  groupNumber: number;
  students: CohortStudent[];
  // Expected from assessReplaceableReadiness.
  summary: OfferingSummary;
};
export type CohortIssueCode = "MIXED_INTAKE" | "MIXED_PROGRAMME" | "INVALID_COHORT_VALUE" | "OFFERING_BLOCKED" | "EMPTY_COHORT";
export type CohortIssue = {
  code: CohortIssueCode;
  message: string;
  offeringId?: string;
  moduleCode?: string;
  moduleName?: string;
  groupNumber?: number;
  values?: string[];
  details?: string[];
};
export type CohortKey = { programme: string; intake: string; semester: string };
export type Cohort = CohortKey & { key: string; offerings: CohortOffering[]; issues: CohortIssue[] };
export type CohortStatus = "BLOCKED" | "READY" | "PUBLISHED";

const collate = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");

// Exact trimmed values. JSON encoding keeps separators inside values unambiguous.
export function cohortKey({ programme, intake, semester }: CohortKey) {
  return JSON.stringify([clean(programme), clean(intake), clean(semester)]);
}

function moduleLabel({ code, name, groupNumber }: CohortOffering) {
  return `${clean(code)} ${clean(name)} (Group ${groupNumber})`.replace(/\s+/g, " ");
}

function sorted(values: Iterable<string>) {
  return [...new Set(values)].sort((a, b) => collate(a, b) || (a < b ? -1 : a > b ? 1 : 0));
}

function offeringFields(offering: CohortOffering) {
  return {
    offeringId: offering.id, moduleCode: clean(offering.code), moduleName: clean(offering.name),
    groupNumber: offering.groupNumber,
  };
}

export function offeringIssues(offering: CohortOffering): CohortIssue[] {
  const issues: CohortIssue[] = [];
  const label = moduleLabel(offering);
  const intakes = sorted(offering.students.map((student) => clean(student.intake)).filter(Boolean));
  const programmes = sorted(offering.students.map((student) => clean(student.programme)).filter(Boolean));
  if (intakes.length > 1) {
    issues.push({
      code: "MIXED_INTAKE", ...offeringFields(offering), values: intakes,
      message: `${label} includes students from more than one intake (${intakes.join(", ")}). Correct the course registration before publishing the affected cohorts.`,
    });
  }
  if (programmes.length > 1) {
    issues.push({
      code: "MIXED_PROGRAMME", ...offeringFields(offering), values: programmes,
      message: `${label} includes students from more than one programme (${programmes.join(", ")}). Correct the course registration before publishing the affected cohorts.`,
    });
  }
  const blankStudent = offering.students.some((student) => !clean(student.programme) || !clean(student.intake));
  if (blankStudent || !clean(offering.semester)) {
    issues.push({
      code: "INVALID_COHORT_VALUE", ...offeringFields(offering),
      message: blankStudent
        ? `${label} includes a student without a recorded programme or intake. Correct the student record before publishing the affected cohorts.`
        : `${label} has no semester. Correct the module offering before publishing the affected cohorts.`,
    });
  }
  return issues;
}

function belongs(student: CohortStudent, cohort: CohortKey) {
  return clean(student.programme) === cohort.programme && clean(student.intake) === cohort.intake;
}

export function groupCohorts(offerings: readonly CohortOffering[]) {
  const cohorts = new Map<string, Cohort>();
  const unassigned: CohortOffering[] = [];
  const invalid: { offering: CohortOffering; issues: CohortIssue[] }[] = [];

  for (const offering of offerings) {
    if (!offering.students.length) {
      unassigned.push(offering);
      continue;
    }
    const issues = offeringIssues(offering);
    const semester = clean(offering.semester);
    const pairs = new Map<string, CohortKey>();
    for (const student of offering.students) {
      const programme = clean(student.programme);
      const intake = clean(student.intake);
      if (!programme || !intake || !semester) continue;
      const key = { programme, intake, semester };
      pairs.set(cohortKey(key), key);
    }
    // Nothing identifies a cohort, so the offering is reported on its own.
    if (!pairs.size) {
      invalid.push({ offering, issues });
      continue;
    }
    for (const [key, value] of pairs) {
      const cohort = cohorts.get(key) ?? { ...value, key, offerings: [], issues: [] };
      cohort.offerings.push(offering);
      cohort.issues.push(...issues);
      cohorts.set(key, cohort);
    }
  }

  const byOffering = (a: CohortOffering, b: CohortOffering) =>
    collate(a.code, b.code) || a.groupNumber - b.groupNumber || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  for (const cohort of cohorts.values()) cohort.offerings.sort(byOffering);
  return {
    cohorts: [...cohorts.values()].sort((a, b) => collate(a.programme, b.programme)
      || collate(a.intake, b.intake) || compareSemesters(a.semester, b.semester)
      || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)),
    unassigned: unassigned.sort(byOffering),
    invalid: invalid.sort((a, b) => byOffering(a.offering, b.offering)),
  };
}

export function cohortStatus(cohort: Cohort) {
  const students = new Set<string>();
  let enrolments = 0;
  let published = 0;
  let ready = 0;
  let blocked = 0;
  let withPublished = 0;
  let legacyDrafts = 0;
  const issues = [...cohort.issues];

  for (const offering of cohort.offerings) {
    for (const student of offering.students) {
      if (!belongs(student, cohort)) continue;
      students.add(student.studentId);
      enrolments++;
    }
    const { summary } = offering;
    if (summary.publishedCount > 0) withPublished++;
    else legacyDrafts += summary.draftCount;

    if (summary.publishedCount > 0 && summary.status === "PUBLISHED") {
      published++;
    } else if (summary.publishedCount === 0 && summary.status === "READY") {
      ready++;
    } else {
      blocked++;
      const details = summary.issues.map((issue) => issue.message);
      const reason = summary.publishedCount > 0
        ? "has published results that need review"
        : "is not ready for publication";
      issues.push({
        code: "OFFERING_BLOCKED", ...offeringFields(offering), details,
        message: `${moduleLabel(offering)} ${reason}.${details.length ? " " + details[0] : ""}`,
      });
    }
  }

  const empty = !cohort.offerings.length || !students.size;
  if (empty) issues.push({ code: "EMPTY_COHORT", message: "This cohort has no enrolled students or module offerings." });
  const status: CohortStatus = empty ? "BLOCKED"
    : published === cohort.offerings.length ? "PUBLISHED"
    : issues.length ? "BLOCKED" : "READY";

  return {
    status,
    publishable: status === "READY",
    partiallyPublished: withPublished > 0 && withPublished < cohort.offerings.length,
    counts: {
      offerings: cohort.offerings.length, students: students.size, enrolments,
      published, ready, blocked, legacyDrafts,
    },
    issues,
  };
}
