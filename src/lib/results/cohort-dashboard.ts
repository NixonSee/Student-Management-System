import { compareSemesters, parseSemester } from "./academic-period";
import { cohortKey, cohortStatus, groupCohorts, type Cohort, type CohortIssue, type CohortKey, type CohortOffering } from "./cohort";
import { normalizeSearch, pageRange } from "./dashboard";
import {
  boardParam, cohortHref, cohortsHref, moduleReviewHref, parseBoard, type CohortFilters, type ReviewNav, type ReviewTab,
} from "./cohort-links";
import type { OfferingPreview, PreviewView } from "./preview";
import { finalStatistics } from "./review";
import type { OfferingSummary } from "./readiness";

export * from "./cohort-links";

// Administrator semester results (Programme + Intake + Semester). Pure: the
// service supplies one read-only snapshot and these functions only select rows.
export type Lecturer = { id: string; name: string };
export type CohortSource = {
  offering: CohortOffering;
  lecturers: Lecturer[];
  enrolments: { id: string; studentId: string; studentNumber: string; name: string; programme: string; intake: string }[];
  results: {
    id: string; enrolmentId: string; status: "DRAFT" | "PUBLISHED"; updatedAt: string;
    finalPercentage: string | null; grade: string | null; outcome: string | null;
  }[];
  preview: PreviewView;
  // Server-only canonical snapshot of the module group's raw records, used to detect changes since review.
  fingerprint: string;
};
const mixedCodes = new Set(["MIXED_INTAKE", "MIXED_PROGRAMME"]);
const registrationCodes = new Set(["MIXED_INTAKE", "MIXED_PROGRAMME", "INVALID_COHORT_VALUE"]);
const collate = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const exact = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// Distinct trimmed labels: mapped semesters newest first, then unmapped labels.
export function semesterOptions(courses: readonly { semester: string }[]) {
  const labels = [...new Set(courses.map((course) => clean(course.semester)).filter(Boolean))];
  const mapped = labels.filter((label) => parseSemester(label)).sort((a, b) => compareSemesters(b, a));
  const unmapped = labels.filter((label) => !parseSemester(label)).sort((a, b) => collate(a, b) || exact(a, b));
  return [...mapped, ...unmapped];
}

// Matches the trimmed semester used by cohort keys. Offerings without a semester
// belong to no cohort and are always reported, whichever semester is selected.
export function semesterScope(courses: readonly { id: string; semester: string }[], semester: string) {
  return courses.filter((course) => semester === "all" || !clean(course.semester) || clean(course.semester) === semester)
    .map((course) => course.id);
}

// A preview that cannot be calculated must never leave an offering looking ready.
export function effectiveSummary(preview: OfferingPreview): OfferingSummary {
  const { readiness } = preview;
  if (preview.state !== "UNAVAILABLE" || readiness.status !== "READY") return readiness;
  return {
    ...readiness, status: "BLOCKED", canCalculate: false,
    issues: [...readiness.issues, ...preview.reasons.map((message) => ({ code: "PREVIEW_UNAVAILABLE", message }))],
  };
}

function moduleLabel({ code, name, groupNumber }: Pick<CohortOffering, "code" | "name" | "groupNumber">) {
  return `${clean(code)} ${clean(name)} (Group ${groupNumber})`;
}

function belongs(student: { programme: string; intake: string }, key: CohortKey) {
  return clean(student.programme) === key.programme && clean(student.intake) === key.intake;
}

// A ready, unpublished module group must also have an available preview.
function missingPreview(offering: CohortOffering, source: CohortSource | undefined) {
  return offering.summary.publishedCount === 0 && offering.summary.status === "READY" && source?.preview.state !== "AVAILABLE";
}

// 9C status, with a second guard: every remaining module needs an available preview.
export function cohortState(cohort: Cohort, sources: ReadonlyMap<string, CohortSource>) {
  const state = cohortStatus(cohort);
  const missing = cohort.offerings.filter((offering) => missingPreview(offering, sources.get(offering.id)));
  if (!missing.length) return state;
  const issues: CohortIssue[] = [...state.issues, ...missing.map((offering) => ({
    code: "OFFERING_BLOCKED" as const, offeringId: offering.id, moduleCode: clean(offering.code),
    moduleName: clean(offering.name), groupNumber: offering.groupNumber,
    message: `${moduleLabel(offering)} has no result preview. Review the module before publishing.`,
  }))];
  const counts = { ...state.counts, ready: state.counts.ready - missing.length, blocked: state.counts.blocked + missing.length };
  return { ...state, status: "BLOCKED" as const, publishable: false, counts, issues };
}

function byModule(a: CohortIssue, b: CohortIssue) {
  return collate(a.moduleCode ?? "", b.moduleCode ?? "") || (a.groupNumber ?? 0) - (b.groupNumber ?? 0)
    || exact(a.code, b.code) || exact(a.offeringId ?? "", b.offeringId ?? "");
}

const actions = {
  BLOCKED: ["View issues", "progress"], READY: ["Review results", "students"], PUBLISHED: ["View published results", "students"],
} as const satisfies Record<string, readonly [string, ReviewTab]>;

export function cohortBoard(sources: readonly CohortSource[], filters: CohortFilters, semesters: readonly string[]) {
  const byId = new Map(sources.map((source) => [source.offering.id, source]));
  const grouped = groupCohorts(sources.map((source) => source.offering));
  const all = grouped.cohorts.map((cohort) => ({ cohort, state: cohortState(cohort, byId) }));
  const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => collate(a, b) || exact(a, b));
  const options = {
    semesters: [...semesters], programmes: sorted(all.map(({ cohort }) => cohort.programme)),
    intakes: sorted(all.map(({ cohort }) => cohort.intake)),
  };
  const resolved = {
    ...filters,
    programme: options.programmes.includes(filters.programme) ? filters.programme : "",
    intake: options.intakes.includes(filters.intake) ? filters.intake : "",
  };
  const query = normalizeSearch(resolved.q);
  // Filters only select rows; membership and readiness were computed above.
  const matched = all.filter(({ cohort }) =>
    (!resolved.programme || cohort.programme === resolved.programme)
    && (!resolved.intake || cohort.intake === resolved.intake)
    && (!query || [cohort.programme, cohort.intake, cohort.semester,
      ...cohort.offerings.flatMap((offering) => [offering.code, offering.name])]
      .some((text) => normalizeSearch(text).includes(query))));
  const counts = { total: matched.length, READY: 0, BLOCKED: 0, PUBLISHED: 0, PARTIAL: 0 };
  for (const { state } of matched) {
    counts[state.status]++;
    if (state.partiallyPublished) counts.PARTIAL++;
  }
  const filtered = matched.filter(({ state }) => !resolved.status
    || (resolved.status === "PARTIAL" ? state.partiallyPublished : state.status === resolved.status));
  const range = pageRange(filtered.length, resolved.page, resolved.size);
  const current = { ...resolved, page: range.page };
  // Carried through every link so returning restores these filters, search and page.
  const board = boardParam(current);
  const rows = filtered.slice(range.offset, range.end).map(({ cohort, state }) => {
    const [label, tab] = actions[state.status];
    return {
      key: cohort.key, programme: cohort.programme, intake: cohort.intake, semester: cohort.semester,
      period: parseSemester(cohort.semester), status: state.status, partiallyPublished: state.partiallyPublished,
      students: state.counts.students, enrolments: state.counts.enrolments,
      // Ready groups plus consistently published groups, out of every module group.
      progress: { done: state.counts.ready + state.counts.published, total: state.counts.offerings },
      issueCount: state.issues.length, action: { label, href: cohortHref(cohort, { tab, board }) },
    };
  });

  // Registration issues are reported once per module group, with every affected semester result.
  const registration = new Map<string, CohortIssue & { href: string; cohorts: { label: string; href: string }[] }>();
  for (const { cohort } of all) {
    for (const issue of cohort.issues) {
      if (!registrationCodes.has(issue.code) || !issue.offeringId) continue;
      const id = issue.offeringId + "\n" + issue.code;
      const entry = registration.get(id) ?? { ...issue, href: moduleReviewHref(issue.offeringId), cohorts: [] };
      entry.cohorts.push({ label: `${cohort.programme} · ${cohort.intake} · ${cohort.semester}`, href: cohortHref(cohort, { board }) });
      registration.set(id, entry);
    }
  }
  const outside = (offering: CohortOffering, messages: string[]) => ({
    id: offering.id, label: moduleLabel(offering), semester: clean(offering.semester), messages,
    href: moduleReviewHref(offering.id),
  });
  return {
    filters: current, options, counts, range, rows,
    registrationIssues: [...registration.values()].sort(byModule),
    invalid: grouped.invalid.map(({ offering, issues }) => outside(offering, issues.map((issue) => issue.message))),
    unassigned: grouped.unassigned.map((offering) => outside(offering, ["No students are enrolled in this module group."])),
  };
}

export type CohortBoard = ReturnType<typeof cohortBoard>;

// Who resolves a requirement. Registration corrections are never a lecturer's task.
export type RequirementOwner = "LECTURER" | "REGISTRATION" | "REVIEW";
export type Requirement = { owner: RequirementOwner; text: string };

// Short, de-duplicated phrases. Full validation messages remain on the module review.
export function requirements(summary: OfferingSummary, registration: readonly CohortIssue[] = [], previewMissing = false) {
  const found = new Map<string, Requirement>();
  const add = (owner: RequirementOwner, text: string) => found.set(owner + "\n" + text, { owner, text });
  if (summary.publishedCount > 0) {
    // Published records are locked; changed sources need an administrator's review, not new marks.
    if (summary.issues.length) add("REVIEW", "Review published result records");
  } else {
    for (const issue of summary.issues) {
      switch (issue.code) {
        case "UNRELEASED":
          add("LECTURER", `Release ${plural(Math.max(1, summary.assessmentCount - summary.releasedCount), "assessment")}`); break;
        case "WEIGHT_TOTAL": add("LECTURER", `Complete assessment weights (${summary.totalWeight}% of 100% allocated)`); break;
        case "MISSING_MARKS": add("LECTURER", `Enter ${plural(summary.missingMarkCount, "missing mark")}`); break;
        case "INVALID_SCORE": add("LECTURER", "Correct marks outside the allowed range"); break;
        case "INVALID_WEIGHT": case "INVALID_MAXIMUM": add("LECTURER", "Correct assessment weight or maximum mark settings"); break;
        case "NO_ASSESSMENTS": add("LECTURER", "Set up assessments"); break;
        case "NO_ENROLMENTS": add("REGISTRATION", "Enrol students in this module group"); break;
        case "INVALID_ROSTER": add("REGISTRATION", "Correct duplicate or misplaced enrolments"); break;
        case "MARK_RELATIONSHIP": case "DUPLICATE_MARK": case "INVALID_ASSESSMENTS":
          add("REVIEW", "Review inconsistent assessment or mark records"); break;
        case "MIXED_RESULTS": case "RESULT_ROSTER": case "RESULT_REGISTRATION": case "INVALID_RESULT": case "STALE_DRAFT":
          add("REVIEW", "Review stored result records"); break;
        case "PREVIEW_UNAVAILABLE": add("REVIEW", "Review the result preview"); break;
        default: add("REVIEW", issue.message);
      }
    }
    if (previewMissing) add("REVIEW", "Review the result preview");
  }
  for (const issue of registration) {
    if (issue.code === "MIXED_INTAKE") add("REGISTRATION", "Separate students from different intakes into their own module groups");
    else if (issue.code === "MIXED_PROGRAMME") add("REGISTRATION", "Separate students from different programmes into their own module groups");
    else if (issue.code === "INVALID_COHORT_VALUE") add("REGISTRATION", "Complete missing programme or intake details");
  }
  return [...found.values()];
}

type Statistics = NonNullable<ReturnType<typeof finalStatistics>>;
export type GroupStatistics =
  | { state: "PREVIEW" | "PUBLISHED"; statistics: Statistics }
  | { state: "WITHHELD" | "UNAVAILABLE" };
export type SemesterCell =
  | { state: "PREVIEW" | "PUBLISHED"; percentage: string | null; grade: string | null; outcome: string | null }
  | { state: "UNAVAILABLE" | "WITHHELD" | "NOT_ENROLLED" | "MULTIPLE" };

function withStatistics(state: "PREVIEW" | "PUBLISHED", statistics: ReturnType<typeof finalStatistics>): GroupStatistics {
  return statistics ? { state, statistics } : { state: "UNAVAILABLE" };
}

export function cohortDetail(sources: readonly CohortSource[], requested: CohortKey,
  nav: ReviewNav = { tab: "progress", board: "" }) {
  const key = cohortKey(requested);
  const byId = new Map(sources.map((source) => [source.offering.id, source]));
  const cohort = groupCohorts(sources.map((source) => source.offering)).cohorts.find((item) => item.key === key);
  if (!cohort) return null;
  const state = cohortState(cohort, byId);
  const mixed = new Set(cohort.issues.filter((issue) => mixedCodes.has(issue.code)).map((issue) => issue.offeringId));
  const students = new Map<string, { studentId: string; studentNumber: string; name: string }>();

  const groups = cohort.offerings.map((offering) => {
    const source = byId.get(offering.id)!;
    // Statistics and cells use this semester result's own students only.
    const own = source.enrolments.filter((entry) => belongs(entry, cohort));
    for (const entry of own) students.set(entry.studentId, entry);
    const { summary } = offering;
    const previewMissing = missingPreview(offering, source);
    const published = summary.publishedCount > 0;
    const enrolled = summary.enrolmentCount;
    const view = {
      id: offering.id, code: offering.code, name: offering.name, groupNumber: offering.groupNumber,
      lecturers: source.lecturers, cohortStudents: own.length, enrolled,
      releasedWeight: summary.releasedWeight, releasedCount: summary.releasedCount, assessmentCount: summary.assessmentCount,
      releasePending: summary.releasedCount < summary.assessmentCount,
      // Marks are counted only for released assessments; unreleased ones are never reported as missing.
      marksExpected: summary.releasedCount * enrolled, marksEntered: summary.releasedCount * enrolled - summary.missingMarkCount,
      status: previewMissing ? "BLOCKED" as const : summary.status, published,
      consistentlyPublished: published && summary.status === "PUBLISHED",
      mixed: mixed.has(offering.id),
      requirements: requirements(summary, cohort.issues.filter((issue) => issue.offeringId === offering.id), previewMissing),
      href: moduleReviewHref(offering.id, cohort, nav),
    };
    return { view, source, own };
  });

  // Column statistics aggregate the cohort's own student results across every group of a module.
  const codes = [...new Map(groups.map(({ view }) => [clean(view.code), clean(view.name)]))]
    .sort(([a], [b]) => collate(a, b) || exact(a, b));
  const columns = codes.map(([code, name]) => {
    const related = groups.filter(({ view }) => clean(view.code) === code);
    const entries = related.flatMap(({ own, source }) => own.map((entry) => ({ entry, source })));
    const distinct = new Set(entries.map(({ entry }) => entry.studentId)).size === entries.length;
    let statistics: GroupStatistics = { state: "UNAVAILABLE" };
    if (related.some(({ view }) => view.mixed)) statistics = { state: "WITHHELD" };
    else if (!distinct || !entries.length) statistics = { state: "UNAVAILABLE" };
    else if (related.every(({ view }) => view.consistentlyPublished)) {
      const rows = entries.map(({ entry, source }) =>
        source.results.find((row) => row.enrolmentId === entry.id && row.status === "PUBLISHED"));
      if (rows.every((row) => row)) statistics = withStatistics("PUBLISHED", finalStatistics(rows.map((row) => row!)));
    } else if (related.every(({ view, source }) => !view.published && source.preview.state === "AVAILABLE")) {
      const rows = entries.map(({ entry, source }) => source.preview.state === "AVAILABLE"
        ? source.preview.rows.find((row) => row.enrolmentId === entry.id) : undefined);
      if (rows.every((row) => row)) statistics = withStatistics("PREVIEW", finalStatistics(rows.map((row) => row!)));
    }
    return { code, name, groups: related.length, statistics };
  });

  const rows = [...students.values()].sort((a, b) => collate(a.studentNumber, b.studentNumber) || exact(a.studentId, b.studentId))
    .map((student) => ({
      studentNumber: student.studentNumber, name: student.name,
      cells: columns.map(({ code }): SemesterCell => {
        const found = groups.flatMap((group) => clean(group.view.code) !== code ? []
          : group.own.filter((entry) => entry.studentId === student.studentId).map((entry) => ({ group, entry })));
        if (!found.length) return { state: "NOT_ENROLLED" };
        if (found.length > 1) return { state: "MULTIPLE" };
        const [{ group: { view, source }, entry }] = found;
        const stored = source.results.find((row) => row.enrolmentId === entry.id && row.status === "PUBLISHED");
        if (stored) return { state: "PUBLISHED", percentage: stored.finalPercentage, grade: stored.grade, outcome: stored.outcome };
        if (view.mixed) return { state: "WITHHELD" };
        const preview = source.preview.state === "AVAILABLE"
          ? source.preview.rows.find((row) => row.enrolmentId === entry.id) : undefined;
        return preview
          ? { state: "PREVIEW", percentage: preview.finalPercentage, grade: preview.grade, outcome: preview.outcome }
          : { state: "UNAVAILABLE" };
      }),
    }));

  // Outstanding work, grouped by lecturer ID so lecturers sharing a name stay separate.
  const label = (view: (typeof groups)[number]["view"]) => `${clean(view.code)} ${clean(view.name)} · Group ${view.groupNumber}`;
  const owned = (owner: RequirementOwner) => groups.map(({ view }) => ({
    id: view.id, label: label(view), href: view.href, lecturers: view.lecturers,
    requirements: view.requirements.filter((item) => item.owner === owner).map((item) => item.text),
  })).filter((item) => item.requirements.length);
  const lecturerWork = owned("LECTURER");
  const byLecturer = new Map<string, { id: string | null; name: string; groups: { id: string; label: string; href: string; requirements: string[] }[] }>();
  for (const { lecturers, ...item } of lecturerWork) {
    for (const person of lecturers.length ? lecturers : [null]) {
      const id = person?.id ?? "";
      const entry = byLecturer.get(id) ?? { id: person?.id ?? null, name: person?.name || "Unassigned lecturer", groups: [] };
      entry.groups.push(item);
      byLecturer.set(id, entry);
    }
  }
  const plain = ({ id, label, href, requirements }: (typeof lecturerWork)[number]) => ({ id, label, href, requirements });
  const registrationWork = owned("REGISTRATION").map(plain);
  const reviewWork = owned("REVIEW").map(plain);

  const progress = { done: state.counts.ready + state.counts.published, total: state.counts.offerings };
  const parts = [
    lecturerWork.length && `${plural(lecturerWork.length, "module group")} ${lecturerWork.length === 1 ? "has" : "have"} outstanding lecturer requirements`,
    registrationWork.length && `${plural(registrationWork.length, "module group")} ${registrationWork.length === 1 ? "needs" : "need"} a registration correction`,
    reviewWork.length && `${plural(reviewWork.length, "module group")} ${reviewWork.length === 1 ? "needs" : "need"} administrator review`,
  ].filter(Boolean);
  const message = state.status === "READY" ? "All remaining modules meet the requirements for publication."
    : state.status === "PUBLISHED" ? "All module results for this semester have been published."
    : parts.length ? `Publication is blocked: ${parts.join("; ")}.` : "Publication is blocked until the issues below are resolved.";

  return {
    programme: cohort.programme, intake: cohort.intake, semester: cohort.semester, period: parseSemester(cohort.semester),
    status: state.status, publishable: state.publishable, partiallyPublished: state.partiallyPublished,
    counts: state.counts, progress, message,
    issues: state.issues.map((issue) => ({ ...issue, href: issue.offeringId ? moduleReviewHref(issue.offeringId, cohort, nav) : null })),
    outstanding: {
      lecturers: [...byLecturer.values()].sort((a, b) => collate(a.name, b.name) || exact(a.id ?? "", b.id ?? "")),
      registration: registrationWork, review: reviewWork,
    },
    groups: groups.map(({ view }) => view),
    columns, rows,
    nav, links: {
      progress: cohortHref(cohort, { ...nav, tab: "progress" }), students: cohortHref(cohort, { ...nav, tab: "students" }),
      board: cohortsHref(nav.board ? parseBoard(nav.board) : { semester: cohort.semester }),
    },
  };
}

export type CohortDetail = NonNullable<ReturnType<typeof cohortDetail>>;
