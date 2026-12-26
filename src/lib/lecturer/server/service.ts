// Internal database service. Only call through authenticated server code.
// userId must come from a verified server session, never a submitted form or URL.
import { Prisma, type PrismaClient } from "../../../generated/prisma/client";
import { canManageAssessment, validateAssessment, type AssessmentInput } from "../assessment-validation";
import { applyMarkAction, type MarkAction } from "../mark-workflow";
import { type Assessment, type Course, type Mark, type MarkEntries, type RosterEntry } from "../types";

export class LecturerServiceError extends Error {
  constructor(public readonly code: "FORBIDDEN" | "NOT_FOUND" | "INVALID" | "CONFLICT", message: string) {
    super(message);
    this.name = "LecturerServiceError";
  }
}

type Tx = Prisma.TransactionClient;

const assessmentSelect = {
  id: true, courseId: true, name: true, type: true, maxMark: true, weight: true,
  status: true, submittedAt: true, submittedById: true, releasedAt: true,
} satisfies Prisma.AssessmentsSelect;
const markSelect = { id: true, assessmentId: true, enrolmentId: true, score: true, updatedAt: true } satisfies Prisma.MarksSelect;
const rosterSelect = {
  id: true, courseId: true, studentId: true,
  student: { select: { studentId: true, firstName: true, lastName: true } },
} satisfies Prisma.EnrolmentsSelect;

function assessmentDTO(row: Prisma.AssessmentsGetPayload<{ select: typeof assessmentSelect }>): Assessment {
  return { id: row.id, courseId: row.courseId, name: row.name, type: row.type,
    maxMark: row.maxMark.toNumber(), weight: row.weight.toNumber(), status: row.status,
    submittedAt: row.submittedAt?.toISOString(), submittedById: row.submittedById ?? undefined,
    releasedAt: row.releasedAt?.toISOString() };
}
function markDTO(row: Prisma.MarksGetPayload<{ select: typeof markSelect }>): Mark {
  return { ...row, score: row.score?.toNumber() ?? null, updatedAt: row.updatedAt.toISOString() };
}
function rosterDTO(row: Prisma.EnrolmentsGetPayload<{ select: typeof rosterSelect }>): RosterEntry {
  return { enrolmentId: row.id, courseId: row.courseId, studentId: row.studentId,
    studentNumber: row.student.studentId, studentName: [row.student.firstName, row.student.lastName].join(" ") };
}

async function requireLecturer(tx: Tx, userId: string) {
  if (typeof userId !== "string" || !userId.trim()) {
    throw new LecturerServiceError("FORBIDDEN", "An active lecturer account is required.");
  }
  const lecturer = await tx.lecturers.findFirst({
    where: { userId, status: "ACTIVE", user: { role: "LECTURER", status: "ACTIVE" } },
    select: { id: true, firstName: true, lastName: true, staffId: true },
  });
  if (!lecturer) throw new LecturerServiceError("FORBIDDEN", "An active lecturer account is required.");
  return lecturer;
}

async function requireAssignment(tx: Tx, lecturerId: string, courseId: string) {
  if (typeof courseId !== "string" || !courseId.trim()) {
    throw new LecturerServiceError("NOT_FOUND", "Course is unavailable.");
  }
  const assignment = await tx.courseLecturers.findUnique({
    where: { courseId_lecturerId: { courseId, lecturerId } }, select: { id: true },
  });
  if (!assignment) throw new LecturerServiceError("NOT_FOUND", "Course is unavailable.");
}

function requireAssessmentInput(input: AssessmentInput) {
    if (!input || typeof input.name !== "string" || typeof input.type !== "string"
      || typeof input.maxMark !== "string" || typeof input.weight !== "string" || input.name.length > 255) {
      throw new LecturerServiceError("INVALID", "Invalid assessment details (name: maximum 255 characters).");
    }
}

async function requireManageableAssessment(tx: Tx, userId: string, courseId: string, assessmentId: string) {
  const lecturer = await requireLecturer(tx, userId);
  await requireAssignment(tx, lecturer.id, courseId);
  if (typeof assessmentId !== "string" || !assessmentId.trim()) {
    throw new LecturerServiceError("NOT_FOUND", "Assessment is unavailable.");
  }
  const row = await tx.assessments.findFirst({ where: { id: assessmentId, courseId }, select: assessmentSelect });
  if (!row) throw new LecturerServiceError("NOT_FOUND", "Assessment is unavailable.");
  const recorded = await tx.marks.count({ where: { assessmentId, score: { not: null } } });
  if (!canManageAssessment(row.status, recorded > 0)) {
    throw new LecturerServiceError("INVALID", "Only draft assessments without recorded scores can be edited or deleted.");
  }
}

async function serializable<T>(db: PrismaClient, work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.$transaction(work, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        if (attempt < 2) continue;
        throw new LecturerServiceError("CONFLICT", "The records changed concurrently. Refresh and try again.");
      }
      throw error;
    }
  }
  throw new LecturerServiceError("CONFLICT", "Refresh and try again.");
}

export type LecturerWorkspace = {
  lecturer: { id: string; name: string; staffId: string };
  courses: Course[];
  assessments: Assessment[];
  roster: RosterEntry[];
  marks: Mark[];
};

export function createLecturerService(db: PrismaClient) {
  async function getWorkspace(userId: string): Promise<LecturerWorkspace> {
    return serializable(db, async (tx) => {
      const lecturer = await requireLecturer(tx, userId);
      const courses = await tx.courses.findMany({
        where: { lecturerAssignments: { some: { lecturerId: lecturer.id } } },
        select: { id: true, code: true, name: true, semester: true, groupNumber: true,
          _count: { select: { enrolments: true } } },
        orderBy: [{ semester: "desc" }, { code: "asc" }, { groupNumber: "asc" }],
      });
      const courseIds = courses.map((course) => course.id);
      const assessments = await tx.assessments.findMany({
        where: { courseId: { in: courseIds } }, select: assessmentSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      const roster = await tx.enrolments.findMany({
        where: { courseId: { in: courseIds } }, select: rosterSelect,
        orderBy: [{ courseId: "asc" }, { student: { studentId: "asc" } }],
      });
      // Exclude marks referencing an enrolment outside the assessment's course.
      // A corrupted mark is detected and rejected by the mutation workflow below.
      const marks = await tx.marks.findMany({
        where: { assessmentId: { in: assessments.map((item) => item.id) } },
        select: { ...markSelect, enrolment: { select: { courseId: true } } },
      });
      const assessmentCourses = new Map(assessments.map((item) => [item.id, item.courseId]));
      return {
        lecturer: { id: lecturer.id, name: [lecturer.firstName, lecturer.lastName].join(" "), staffId: lecturer.staffId },
        courses: courses.map(({ _count, ...course }) => ({ ...course, enrolledStudents: _count.enrolments })),
        assessments: assessments.map(assessmentDTO),
        roster: roster.map(rosterDTO),
        marks: marks.filter((mark) => assessmentCourses.get(mark.assessmentId) === mark.enrolment.courseId)
          .map(({ enrolment: _enrolment, ...mark }) => { void _enrolment; return markDTO(mark); }),
      };
    });
  }

  async function createAssessment(userId: string, courseId: string, input: AssessmentInput): Promise<Assessment> {
    requireAssessmentInput(input);
    return serializable(db, async (tx) => {
      const lecturer = await requireLecturer(tx, userId);
      await requireAssignment(tx, lecturer.id, courseId);
      const assessments = await tx.assessments.findMany({ where: { courseId }, select: { weight: true } });
      const validated = validateAssessment(input, assessments.map((item) => ({ weight: item.weight.toNumber() })));
      if (!validated.ok) throw new LecturerServiceError("INVALID", validated.error);
      const row = await tx.assessments.create({ data: { courseId, ...validated.value }, select: assessmentSelect });
      return assessmentDTO(row);
    });
  }

  async function updateAssessment(userId: string, courseId: string, assessmentId: string, input: AssessmentInput): Promise<Assessment> {
    requireAssessmentInput(input);
    return serializable(db, async (tx) => {
      await requireManageableAssessment(tx, userId, courseId, assessmentId);
      const others = await tx.assessments.findMany({
        where: { courseId, id: { not: assessmentId } }, select: { weight: true },
      });
      const validated = validateAssessment(input, others.map((item) => ({ weight: item.weight.toNumber() })));
      if (!validated.ok) throw new LecturerServiceError("INVALID", validated.error);
      const changed = await tx.assessments.updateMany({
        where: { id: assessmentId, courseId, status: "DRAFT", marks: { none: { score: { not: null } } } },
        data: validated.value,
      });
      if (changed.count !== 1) throw new LecturerServiceError("CONFLICT", "Assessment changed. Refresh and try again.");
      return assessmentDTO(await tx.assessments.findUniqueOrThrow({ where: { id: assessmentId }, select: assessmentSelect }));
    });
  }

  async function deleteAssessment(userId: string, courseId: string, assessmentId: string): Promise<void> {
    return serializable(db, async (tx) => {
      await requireManageableAssessment(tx, userId, courseId, assessmentId);
      // Remove only empty placeholder rows. Restrict FK and transaction protect recorded marks.
      await tx.marks.deleteMany({ where: { assessmentId, score: null } });
      const deleted = await tx.assessments.deleteMany({
        where: { id: assessmentId, courseId, status: "DRAFT", marks: { none: { score: { not: null } } } },
      });
      if (deleted.count !== 1) throw new LecturerServiceError("CONFLICT", "Assessment changed. Refresh and try again.");
    });
  }

  async function changeMarks(
    userId: string, courseId: string, assessmentId: string, action: MarkAction, entries: MarkEntries,
  ): Promise<{ assessment: Assessment; marks: Mark[] }> {
    if (typeof assessmentId !== "string" || !assessmentId.trim()) throw new LecturerServiceError("NOT_FOUND", "Assessment is unavailable.");
    if (!["save", "submit", "release"].includes(action)) throw new LecturerServiceError("INVALID", "Invalid mark action.");
    if (!entries || typeof entries !== "object" || Array.isArray(entries)
      || Object.values(entries).some((value) => typeof value !== "string" || value.length > 32)) {
      throw new LecturerServiceError("INVALID", "Invalid mark entries.");
    }
    return serializable(db, async (tx) => {
      const lecturer = await requireLecturer(tx, userId);
      await requireAssignment(tx, lecturer.id, courseId);
      const row = await tx.assessments.findFirst({ where: { id: assessmentId, courseId }, select: assessmentSelect });
      if (!row) throw new LecturerServiceError("NOT_FOUND", "Assessment is unavailable.");
      const roster = (await tx.enrolments.findMany({ where: { courseId }, select: rosterSelect })).map(rosterDTO);
      const persisted = (await tx.marks.findMany({ where: { assessmentId }, select: markSelect })).map(markDTO);
      // Missing keys preserve stored scores; explicit blanks clear marks in drafts.
      const combined = Object.fromEntries(persisted.map((mark) => [mark.enrolmentId, mark.score === null ? "" : String(mark.score)]));
      const now = new Date().toISOString();
      const result = applyMarkAction({ assessments: [assessmentDTO(row)], marks: persisted }, {
        action, courseId, assessmentId, entries: { ...combined, ...entries }, lecturerId: lecturer.id, now,
      }, roster);
      if (!result.ok) throw new LecturerServiceError("INVALID", result.error);
      const oldScores = new Map(persisted.map((mark) => [mark.enrolmentId, mark]));
      if (action !== "release") {
        for (const mark of result.state.marks) {
          const previous = oldScores.get(mark.enrolmentId);
          if (previous?.score === mark.score && previous) continue;
          await tx.marks.upsert({
            where: { assessmentId_enrolmentId: { assessmentId, enrolmentId: mark.enrolmentId } },
            create: { assessmentId, enrolmentId: mark.enrolmentId, score: mark.score },
            update: { score: mark.score },
          });
        }
      }
      if (action !== "save") {
        const changed = await tx.assessments.updateMany({
          where: { id: assessmentId, status: action === "submit" ? "DRAFT" : "SUBMITTED" },
          data: action === "submit"
            ? { status: "SUBMITTED", submittedById: lecturer.id, submittedAt: new Date(now) }
            : { status: "RELEASED", releasedAt: new Date(now) },
        });
        if (changed.count !== 1) throw new LecturerServiceError("CONFLICT", "Assessment status changed. Refresh and try again.");
      }
      const saved = await tx.assessments.findUniqueOrThrow({ where: { id: assessmentId }, select: assessmentSelect });
      const marks = await tx.marks.findMany({ where: { assessmentId }, select: markSelect });
      return { assessment: assessmentDTO(saved), marks: marks.map(markDTO) };
    });
  }

  return { getWorkspace, createAssessment, updateAssessment, deleteAssessment, changeMarks };
}
