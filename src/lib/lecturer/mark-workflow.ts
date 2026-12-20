import { inspectMarkEntries, toMarkEntries } from "./mark-validation";
import type { Assessment, Mark, MarkEntries, RosterEntry } from "./types";

export type MarkState = { assessments: Assessment[]; marks: Mark[] };
export type MarkAction = "save" | "submit" | "release";
type MarkRequest = {
  action: MarkAction;
  courseId: string;
  assessmentId: string;
  entries: MarkEntries;
  lecturerId: string;
  now: string;
};
export type MarkActionResult =
  | { ok: true; state: MarkState }
  | { ok: false; error: string };

// Pure demo workflow. The server implementation must load the assigned lecturer,
// assessment and roster from PostgreSQL, authorize the request, then write atomically.
export function applyMarkAction(state: MarkState, request: MarkRequest, roster: RosterEntry[]): MarkActionResult {
  const assessment = state.assessments.find((item) => item.id === request.assessmentId && item.courseId === request.courseId);
  if (!assessment) return { ok: false, error: "Assessment not found for this course." };

  const allowed = request.action === "release" ? assessment.status === "SUBMITTED" : assessment.status === "DRAFT";
  if (!allowed) return { ok: false, error: "This action is not allowed for the current assessment status." };

  const enrolmentIds = new Set(roster.map((entry) => entry.enrolmentId));
  if (!roster.length || enrolmentIds.size !== roster.length || roster.some((entry) => entry.courseId !== assessment.courseId)) {
    return { ok: false, error: "A valid course enrolment roster is required." };
  }

  const existingMarks = state.marks.filter((mark) => mark.assessmentId === assessment.id);
  if (existingMarks.some((mark) => !enrolmentIds.has(mark.enrolmentId)) || new Set(existingMarks.map((mark) => mark.enrolmentId)).size !== existingMarks.length) {
    return { ok: false, error: "The saved marks do not match this course roster." };
  }

  // Release uses only submitted, saved marks, not editable client input.
  const entries = request.action === "release" ? toMarkEntries(existingMarks, assessment.id) : request.entries;
  if (Object.keys(entries).some((id) => !enrolmentIds.has(id))) {
    return { ok: false, error: "Marks contain an enrolment outside this course." };
  }
  const checked = inspectMarkEntries(entries, roster, assessment.maxMark);
  if (checked.invalid) return { ok: false, error: "Correct all invalid marks before continuing." };
  if (request.action !== "save" && checked.missing) {
    return { ok: false, error: `Enter marks for all students. ${checked.missing} mark(s) are missing.` };
  }

  if (request.action === "release") {
    return {
      ok: true,
      state: {
        ...state,
        assessments: state.assessments.map((item) => item.id === assessment.id
          ? { ...item, status: "RELEASED", releasedAt: request.now }
          : item),
      },
    };
  }

  const byEnrolment = new Map(existingMarks.map((mark) => [mark.enrolmentId, mark]));
  const savedMarks: Mark[] = roster.map((entry) => {
    const previous = byEnrolment.get(entry.enrolmentId);
    const score = checked.scores[entry.enrolmentId];
    if (previous && previous.score === score) return previous;
    return {
      id: previous?.id ?? `MARK-${assessment.id}-${entry.enrolmentId}`,
      assessmentId: assessment.id,
      enrolmentId: entry.enrolmentId,
      score,
      updatedAt: request.now,
    };
  });

  return {
    ok: true,
    state: {
      assessments: request.action === "submit"
        ? state.assessments.map((item) => item.id === assessment.id
          ? { ...item, status: "SUBMITTED", submittedAt: request.now, submittedById: request.lecturerId }
          : item)
        : state.assessments,
      marks: [...state.marks.filter((mark) => mark.assessmentId !== assessment.id), ...savedMarks],
    },
  };
}
