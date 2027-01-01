import { cohortKey, groupCohorts, type CohortKey } from "./cohort";
import { cohortState, type CohortSource } from "./cohort-dashboard";

// Semester publication plan (Programme + Intake + Semester). Pure: the service
// supplies a snapshot; only the transaction in server/publication.ts writes.
export type PublicationRefusal = "NOT_FOUND" | "PUBLISHED" | "BLOCKED" | "REGISTRATION" | "INCONSISTENT";
export type PublicationWrite = {
  enrolmentId: string;
  // An existing legacy draft is replaced; otherwise a new result record is created.
  resultId: string | null;
  updatedAt: string | null;
  finalPercentage: string;
  grade: string;
  outcome: "PASS" | "FAIL";
};
export type PublicationSummary = {
  programme: string; intake: string; semester: string;
  students: number;
  studentsReceiving: number;
  results: number; create: number; replaceDrafts: number;
  moduleGroups: { id: string; label: string; students: number }[];
  preserved: { groups: { id: string; label: string }[]; results: number };
};

const registrationCodes = new Set(["MIXED_INTAKE", "MIXED_PROGRAMME", "INVALID_COHORT_VALUE"]);
const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const refusals: Record<PublicationRefusal, string> = {
  NOT_FOUND: "Semester results are unavailable.",
  PUBLISHED: "These semester results have already been published.",
  BLOCKED: "These semester results are not ready for publication. Resolve the outstanding requirements in Module Progress.",
  REGISTRATION: "Registration corrections are required before publication. Resolve the registration issues in Module Progress.",
  INCONSISTENT: "The semester results changed or are inconsistent. Refresh the Semester Review and check it again.",
};

function label({ code, name, groupNumber }: { code: string; name: string; groupNumber: number }) {
  return `${clean(code)} ${clean(name)} · Group ${groupNumber}`;
}

// Historical results for this cohort's own students that publication leaves untouched.
function publishedOwnResults(source: CohortSource | undefined, belongs: (entry: { programme: string; intake: string }) => boolean) {
  if (!source) return 0;
  const own = new Set(source.enrolments.filter(belongs).map((entry) => entry.id));
  return source.results.filter((row) => row.status === "PUBLISHED" && own.has(row.enrolmentId)).length;
}

export function planSemesterPublication(sources: readonly CohortSource[], requested: CohortKey) {
  const key = cohortKey(requested);
  const byId = new Map(sources.map((source) => [source.offering.id, source]));
  const cohort = groupCohorts(sources.map((source) => source.offering)).cohorts.find((item) => item.key === key);
  const refuse = (code: PublicationRefusal, scope = { offeringIds: [] as string[], studentIds: [] as string[] }) =>
    ({ ok: false as const, code, reason: refusals[code], ...scope });
  if (!cohort) return refuse("NOT_FOUND");

  const belongs = (student: { programme: string; intake: string }) =>
    clean(student.programme) === cohort.programme && clean(student.intake) === cohort.intake;
  // Everything the transaction must lock: every module group and every cohort student.
  const scope = {
    offeringIds: cohort.offerings.map((offering) => offering.id).sort(),
    studentIds: [...new Set(cohort.offerings.flatMap((offering) =>
      offering.students.filter(belongs).map((student) => student.studentId)))].sort(),
  };
  const state = cohortState(cohort, byId);
  if (cohort.issues.some((issue) => registrationCodes.has(issue.code))) return refuse("REGISTRATION", scope);
  if (state.status === "PUBLISHED") return refuse("PUBLISHED", scope);
  if (state.status !== "READY" || !state.publishable) return refuse("BLOCKED", scope);

  const remaining = cohort.offerings.filter((offering) => offering.summary.publishedCount === 0);
  const preserved = cohort.offerings.filter((offering) => offering.summary.publishedCount > 0);
  if (!remaining.length) return refuse("PUBLISHED", scope);

  const writes: PublicationWrite[] = [];
  const receiving = new Set<string>();
  const moduleGroups: PublicationSummary["moduleGroups"] = [];
  for (const offering of remaining) {
    const source = byId.get(offering.id);
    if (!source || source.preview.state !== "AVAILABLE" || offering.summary.status !== "READY") return refuse("INCONSISTENT", scope);
    // Defensive: a group holding another cohort's students is never published from here.
    if (source.enrolments.some((entry) => !belongs(entry))) return refuse("REGISTRATION", scope);
    const rows = new Map(source.preview.rows.map((row) => [row.enrolmentId, row]));
    if (rows.size !== source.enrolments.length || rows.size !== offering.summary.enrolmentCount) return refuse("INCONSISTENT", scope);
    const existing = new Map(source.results.map((row) => [row.enrolmentId, row]));
    for (const entry of source.enrolments) {
      const row = rows.get(entry.id);
      const previous = existing.get(entry.id);
      if (!row || (previous && previous.status !== "DRAFT")) return refuse("INCONSISTENT", scope);
      writes.push({
        enrolmentId: entry.id, resultId: previous?.id ?? null, updatedAt: previous?.updatedAt ?? null,
        finalPercentage: row.finalPercentage, grade: row.grade, outcome: row.outcome,
      });
      receiving.add(entry.studentId);
    }
    moduleGroups.push({ id: offering.id, label: label(offering), students: source.enrolments.length });
  }

  const summary: PublicationSummary = {
    programme: cohort.programme, intake: cohort.intake, semester: cohort.semester,
    students: scope.studentIds.length, studentsReceiving: receiving.size,
    results: writes.length, create: writes.filter((write) => !write.resultId).length,
    replaceDrafts: writes.filter((write) => write.resultId).length,
    moduleGroups,
    preserved: {
      groups: preserved.map((offering) => ({ id: offering.id, label: label(offering) })),
      results: preserved.reduce((total, offering) => total + publishedOwnResults(byId.get(offering.id), belongs), 0),
    },
  };
  return { ok: true as const, ...scope, writes, summary };
}

export type PublicationPlan = ReturnType<typeof planSemesterPublication>;

// Canonical input for the review version: the cohort key plus every module group's raw data.
export function semesterFingerprint(sources: readonly CohortSource[], requested: CohortKey) {
  const key = cohortKey(requested);
  const cohort = groupCohorts(sources.map((source) => source.offering)).cohorts.find((item) => item.key === key);
  if (!cohort) return null;
  const byId = new Map(sources.map((source) => [source.offering.id, source]));
  return JSON.stringify([key, cohort.offerings.map((offering) => offering.id).sort()
    .map((id) => [id, byId.get(id)?.fingerprint ?? ""])]);
}
