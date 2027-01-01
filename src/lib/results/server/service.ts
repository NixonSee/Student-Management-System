// Internal service. Only the server entry point supplies a verified session user ID.
import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "../../../generated/prisma/client";
import { assessReadiness, assessReplaceableReadiness, summarizeOfferings, type ReadinessInput } from "../readiness";
import { previewOffering, previewView } from "../preview";
import {
  cohortBoard, cohortDetail, effectiveSummary, readCohortFilters, readCohortKey, readReviewNav, semesterOptions, semesterScope,
  type CohortSource,
} from "../cohort-dashboard";
import type { CohortKey } from "../cohort";
import { type Lecturer, type SearchParams } from "../dashboard";
import { planSemesterPublication, semesterFingerprint } from "../semester-publication";

export class ReadinessServiceError extends Error {
  constructor(public readonly code: "FORBIDDEN" | "NOT_FOUND" | "UNAVAILABLE" | "CONFLICT" | "INVALID", message: string) {
    super(message);
    this.name = "ReadinessServiceError";
  }
}

type Tx = Prisma.TransactionClient;
type MarkRow = ReadinessInput["marks"][number] & { id: string; assessmentCourse: string; enrolmentCourse: string };

export async function requireActiveAdmin(tx: Tx, userId: string, lock = false) {
  const forbidden = new ReadinessServiceError("FORBIDDEN", "An active administrator account is required.");
  if (typeof userId !== "string" || !userId.trim()) throw forbidden;
  if (lock) await tx.$queryRaw`SELECT id FROM "Users" WHERE id = ${userId} FOR SHARE`;
  const admin = await tx.users.findFirst({
    where: { id: userId, role: "ADMIN", status: "ACTIVE" }, select: { id: true },
  });
  if (!admin) throw forbidden;
}

async function teachingAssignments(tx: Tx, courseId?: string) {
  const assignments = await tx.courseLecturers.findMany({
    where: courseId ? { courseId } : {},
    select: { courseId: true, lecturer: { select: { id: true, firstName: true, lastName: true } } },
    orderBy: { lecturerId: "asc" },
  });
  const byCourse = new Map<string, Lecturer[]>();
  for (const { courseId, lecturer } of assignments) {
    const people = byCourse.get(courseId) ?? [];
    people.push({ id: lecturer.id, name: [lecturer.firstName, lecturer.lastName].join(" ").trim() });
    byCourse.set(courseId, people);
  }
  return byCourse;
}

// A single ID requests details. A batch requests just the data needed for validation.
async function loadOfferings(tx: Tx, scope?: string | string[]) {
  const detail = typeof scope === "string";
  const ids = detail ? [scope] : scope;
  if (ids?.length === 0) return [];
  const courseFilter = ids ? { courseId: { in: ids } } : {};
  const courses = await tx.courses.findMany({
    where: ids ? { id: { in: ids } } : {},
    orderBy: [{ semester: "desc" }, { code: "asc" }, { groupNumber: "asc" }],
    select: {
      id: true, code: true, name: true, semester: true, groupNumber: true,
      enrolments: {
        select: {
          id: true, courseId: true, studentId: true, registeredAt: true, registeredById: detail,
          // Programme and intake identify semester results; names appear in the Semester Review.
          student: { select: { status: true, firstName: true, lastName: true, studentId: true, programme: true, intake: true } },
        },
        orderBy: { studentId: "asc" },
      },
    },
  });

  if (!courses.length) return [];
  const definitions = await tx.assessments.findMany({
    where: courseFilter,
    select: {
      id: true, courseId: true, name: detail, type: detail, maxMark: true, weight: true,
      status: true, updatedAt: true, releasedAt: true,
      submittedAt: detail, submittedById: detail,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const assessmentsByCourse = new Map<string, typeof definitions>();
  for (const assessment of definitions) {
    const group = assessmentsByCourse.get(assessment.courseId) ?? [];
    group.push(assessment);
    assessmentsByCourse.set(assessment.courseId, group);
  }

  const existing = await tx.result.findMany({
    where: ids ? { enrolment: courseFilter } : {},
    orderBy: detail ? { enrolmentId: "asc" } : undefined,
    select: {
      id: true, updatedAt: true,
      enrolmentId: true, status: true, finalPercentage: true, grade: true, outcome: true,
      calculatedAt: true, publishedAt: true, publishedById: true,
    },
  });
  const resultByEnrolment = new Map(existing.map((result) => [result.enrolmentId, result]));

  // Compare both sides in PostgreSQL. A mismatched link blocks both offerings,
  // but its score and all unreleased scores stay in the database.
  const rows = await tx.$queryRaw<MarkRow[]>`
    SELECT m.id, m."assessmentId", m."enrolmentId", m."updatedAt",
           a."courseId" AS "assessmentCourse", e."courseId" AS "enrolmentCourse",
           CASE WHEN a."status" = 'RELEASED' AND a."courseId" = e."courseId" THEN m."score" END AS score
    FROM "Marks" m
    JOIN "Assessments" a ON a.id = m."assessmentId"
    JOIN "Enrolments" e ON e.id = m."enrolmentId"
    WHERE (a."status" = 'RELEASED' OR a."courseId" <> e."courseId")
    ${ids ? Prisma.sql`AND (a."courseId" IN (${Prisma.join(ids)}) OR e."courseId" IN (${Prisma.join(ids)}))` : Prisma.empty}
    ${detail ? Prisma.sql`ORDER BY m."assessmentId", m."enrolmentId"` : Prisma.empty}
  `;
  const marksByCourse = new Map<string, MarkRow[]>();
  for (const row of rows) {
    for (const id of new Set([row.assessmentCourse, row.enrolmentCourse])) {
      const group = marksByCourse.get(id) ?? [];
      group.push(row);
      marksByCourse.set(id, group);
    }
  }

  return courses.map((course) => {
    const marks = marksByCourse.get(course.id) ?? [];
    const assessments = assessmentsByCourse.get(course.id) ?? [];
    const results = detail ? existing : course.enrolments.flatMap((entry) => resultByEnrolment.get(entry.id) ?? []);
    const summary = assessReadiness({ ...course, assessments, marks, results });
    return { course, assessments, marks, summary, results, resultByEnrolment };
  });
}

export function validateCourseId(courseId: string) {
  if (typeof courseId !== "string" || !courseId.trim() || courseId.length > 200 || /[\/\\\0]/.test(courseId)) {
    throw new ReadinessServiceError("NOT_FOUND", "Module offering is unavailable.");
  }
}

export async function loadOffering(tx: Tx, courseId: string) {
  const [row] = await loadOfferings(tx, courseId);
  if (!row) throw new ReadinessServiceError("NOT_FOUND", "Module offering is unavailable.");
  return row;
}

const iso = (value: Date | null) => value?.toISOString() ?? null;

// Canonical raw records of one module group. Any change to the roster, a student's
// programme or intake, an assessment, a released mark or a result changes it.
function fingerprint({ course, assessments, marks, results }: Awaited<ReturnType<typeof loadOfferings>>[number]) {
  return JSON.stringify({
    course: [course.id, course.code, course.name, course.semester, course.groupNumber],
    enrolments: course.enrolments.map(({ id, studentId, registeredAt, student }) =>
      [id, studentId, iso(registeredAt), student.programme, student.intake, student.status]),
    assessments: assessments.map(({ id, maxMark, weight, status, updatedAt, releasedAt }) =>
      [id, maxMark.toString(), weight.toString(), status, iso(updatedAt), iso(releasedAt)]),
    marks: [...marks].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map(({ id, assessmentId, enrolmentId, score, updatedAt,
      assessmentCourse, enrolmentCourse }) => [id, assessmentId, enrolmentId, score?.toString() ?? null, iso(updatedAt),
      assessmentCourse, enrolmentCourse]),
    results: results.map(({ id, enrolmentId, status, finalPercentage, grade, outcome, calculatedAt, publishedAt, publishedById, updatedAt }) =>
      [id, enrolmentId, status, finalPercentage?.toString() ?? null, grade, outcome, iso(calculatedAt), iso(publishedAt),
        publishedById, iso(updatedAt)]),
  });
}

// Every module group in the semester scope, with its cohort readiness and preview.
// Nothing is written; previews are calculated in this read-only snapshot.
export async function loadCohortSources(tx: Tx, courses: { id: string; semester: string }[], semester: string) {
  const ids = semesterScope(courses, semester);
  const assignments = await teachingAssignments(tx);
  const sources: CohortSource[] = [];
  for (let start = 0; start < ids.length; start += 100) {
    for (const row of await loadOfferings(tx, ids.slice(start, start + 100))) {
      const { course, assessments, marks, results } = row;
      const preview = previewOffering({ ...course, assessments, marks, results });
      const people = (s: { programme: string; intake: string }) => ({ programme: s.programme, intake: s.intake });
      sources.push({
        offering: {
          id: course.id, code: course.code, name: course.name, semester: course.semester, groupNumber: course.groupNumber,
          students: course.enrolments.map(({ studentId, student }) => ({ studentId, ...people(student) })),
          summary: effectiveSummary(preview),
        },
        lecturers: (assignments.get(course.id) ?? []).map(({ id, name }) => ({ id, name })),
        enrolments: course.enrolments.map(({ id, studentId, student }) => ({
          id, studentId, studentNumber: student.studentId, ...people(student),
          name: [student.firstName, student.lastName].join(" ").trim(),
        })),
        results: results.map(({ id, enrolmentId, status, updatedAt, finalPercentage, grade, outcome }) => ({
          id, enrolmentId, status, updatedAt: updatedAt.toISOString(), finalPercentage: finalPercentage?.toFixed(2) ?? null, grade, outcome,
        })),
        preview: previewView(preview),
        fingerprint: fingerprint(row),
      });
    }
  }
  return sources;
}

// The review version: a temporary comparison, never stored or used for authorisation.
export function cohortVersion(sources: readonly CohortSource[], key: CohortKey) {
  const material = semesterFingerprint(sources, key);
  return material === null ? null : createHash("sha256").update(material).digest("hex");
}

async function publicationDetails(tx: Tx, results: ReadinessInput["results"]) {
  const published = results.filter((row) => row.status === "PUBLISHED");
  if (!published.length) return null;
  const { publishedAt, publishedById } = published[0];
  const sameTime = publishedAt && published.every((row) =>
    row.publishedAt?.getTime() === publishedAt.getTime() && row.calculatedAt && row.calculatedAt <= publishedAt);
  const samePublisher = publishedById && published.every((row) => row.publishedById === publishedById);
  // Users has no administrator name field. Match the shared session display name
  // only when the records identify one verified administrator.
  const admin = samePublisher && await tx.users.findFirst({
    where: { id: publishedById, role: "ADMIN" }, select: { id: true },
  });
  return {
    count: published.length,
    publishedAt: sameTime ? publishedAt.toISOString() : null,
    publisher: admin ? "Administrator" : null,
  };
}

export function createReadinessService(db: PrismaClient) {
  async function read<T>(userId: string, query: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await db.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await requireActiveAdmin(tx, userId);
        return query(tx);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    } catch (error) {
      if (error instanceof ReadinessServiceError) throw error;
      throw new ReadinessServiceError("UNAVAILABLE", "Unable to load result readiness. Please try again.");
    }
  }

  function getDashboard(userId: string) {
    return read(userId, async (tx) => {
      const rows = await loadOfferings(tx);
      return summarizeOfferings(rows.map((row) => row.summary));
    });
  }

  function getOffering(userId: string, courseId: string) {
    return read(userId, async (tx) => {
      validateCourseId(courseId);
      const source = await loadOffering(tx, courseId);
      const { course, assessments, marks, resultByEnrolment } = source;
      const lecturers = (await teachingAssignments(tx, courseId)).get(courseId) ?? [];
      return {
        // Read-only review: stored drafts are replaced at semester publication, so they never block.
        summary: assessReplaceableReadiness({ ...course, assessments, marks, results: source.results }),
        publication: await publicationDetails(tx, source.results),
        // Calculated in this read-only snapshot for administrators only. Never stored.
        preview: previewView(previewOffering({ ...course, assessments, marks, results: source.results })),
        lecturers: lecturers.map((person) => person.name),
        enrolments: course.enrolments.map(({ id, student }) => {
          const result = resultByEnrolment.get(id);
          return {
            id, studentNumber: student.studentId, name: `${student.firstName} ${student.lastName}`,
            academicStatus: student.status, resultStatus: result?.status ?? null,
            finalPercentage: result?.finalPercentage?.toFixed(2) ?? null,
            grade: result?.grade ?? null, outcome: result?.outcome ?? null,
          };
        }),
        assessments: assessments.map(({ id, name, type, status, maxMark, weight, releasedAt }) => ({
          id, name, type, status, maxMark: maxMark.toString(), weight: weight.toString(),
          releasedAt: releasedAt?.toISOString() ?? null,
        })),
        releasedMarks: marks
          .filter((mark) => mark.assessmentCourse === courseId && mark.enrolmentCourse === courseId)
          .map(({ assessmentId, enrolmentId, score }) => ({ assessmentId, enrolmentId, score: score?.toString() ?? null })),
      };
    });
  }

  // Semester results: cohorts are grouped and assessed before any filter is applied.
  function getCohortBoard(userId: string, params: SearchParams) {
    return read(userId, async (tx) => {
      const courses = await tx.courses.findMany({ select: { id: true, semester: true } });
      const semesters = semesterOptions(courses);
      const filters = readCohortFilters(params, semesters);
      return cohortBoard(await loadCohortSources(tx, courses, filters.semester), filters, semesters);
    });
  }

  function getCohortSemester(userId: string, params: SearchParams) {
    return read(userId, async (tx) => {
      const key = readCohortKey(params);
      if (!key) throw new ReadinessServiceError("NOT_FOUND", "Semester results are unavailable.");
      const courses = await tx.courses.findMany({ select: { id: true, semester: true } });
      const sources = await loadCohortSources(tx, courses, key.semester);
      const detail = cohortDetail(sources, key, readReviewNav(params));
      if (!detail) throw new ReadinessServiceError("NOT_FOUND", "Semester results are unavailable.");
      const plan = planSemesterPublication(sources, key);
      return {
        ...detail, version: cohortVersion(sources, key)!,
        publication: plan.ok ? { ok: true as const, summary: plan.summary } : { ok: false as const, reason: plan.reason },
      };
    });
  }

  return { getDashboard, getOffering, getCohortBoard, getCohortSemester };
}

export type OfferingDetail = Awaited<ReturnType<ReturnType<typeof createReadinessService>["getOffering"]>>;
