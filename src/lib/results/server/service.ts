// Internal service. Only the server entry point supplies a verified session user ID.
import { Prisma, type PrismaClient } from "../../../generated/prisma/client";
import { assessReadiness, summarizeOfferings, type ReadinessInput } from "../readiness";

export class ReadinessServiceError extends Error {
  constructor(public readonly code: "FORBIDDEN" | "NOT_FOUND" | "UNAVAILABLE", message: string) {
    super(message);
    this.name = "ReadinessServiceError";
  }
}

type Tx = Prisma.TransactionClient;
type MarkRow = ReadinessInput["marks"][number] & { assessmentCourse: string; enrolmentCourse: string };

// Keep related reads sequential on the transaction's single PostgreSQL connection.
async function loadOfferings(tx: Tx, courseId?: string) {
  const detail = courseId !== undefined;
  const courses = await tx.courses.findMany({
    where: detail ? { id: courseId } : {},
    orderBy: [{ semester: "desc" }, { code: "asc" }, { groupNumber: "asc" }],
    select: {
      id: true, code: true, name: true, semester: true, groupNumber: true,
      enrolments: {
        select: {
          id: true, courseId: true, studentId: true, registeredAt: true,
          student: { select: { status: true, firstName: detail, lastName: detail, studentId: detail } },
        },
        orderBy: { studentId: "asc" },
      },
    },
  });

  if (!courses.length) return [];
  const definitions = await tx.assessments.findMany({
    where: detail ? { courseId } : {},
    select: {
      id: true, courseId: true, name: detail, type: detail, maxMark: true, weight: true,
      status: true, updatedAt: true, releasedAt: true,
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
    where: detail ? { enrolment: { courseId } } : {},
    select: {
      enrolmentId: true, status: true, finalPercentage: true, grade: true, outcome: true,
      calculatedAt: true, publishedAt: true, publishedById: true,
    },
  });
  const resultByEnrolment = new Map(existing.map((result) => [result.enrolmentId, result]));

  // Compare both sides in PostgreSQL. A mismatched link blocks both offerings,
  // but its score and all unreleased scores stay in the database.
  const rows = await tx.$queryRaw<MarkRow[]>`
    SELECT m."assessmentId", m."enrolmentId", m."updatedAt",
           a."courseId" AS "assessmentCourse", e."courseId" AS "enrolmentCourse",
           CASE WHEN a."status" = 'RELEASED' AND a."courseId" = e."courseId" THEN m."score" END AS score
    FROM "Marks" m
    JOIN "Assessments" a ON a.id = m."assessmentId"
    JOIN "Enrolments" e ON e.id = m."enrolmentId"
    WHERE (a."status" = 'RELEASED' OR a."courseId" <> e."courseId")
    ${detail ? Prisma.sql`AND (a."courseId" = ${courseId} OR e."courseId" = ${courseId})` : Prisma.empty}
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
    const results = course.enrolments.flatMap((entry) => resultByEnrolment.get(entry.id) ?? []);
    const summary = assessReadiness({ ...course, assessments, marks, results });
    return { course, assessments, marks, summary, resultByEnrolment };
  });
}

export function createReadinessService(db: PrismaClient) {
  async function read<T>(userId: string, query: (tx: Tx) => Promise<T>): Promise<T> {
    const forbidden = new ReadinessServiceError("FORBIDDEN", "An active administrator account is required.");
    if (typeof userId !== "string" || !userId.trim()) throw forbidden;
    try {
      return await db.$transaction(async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const admin = await tx.users.findFirst({
          where: { id: userId, role: "ADMIN", status: "ACTIVE" }, select: { id: true },
        });
        if (!admin) throw forbidden;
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
      const missing = new ReadinessServiceError("NOT_FOUND", "Module offering is unavailable.");
      if (typeof courseId !== "string" || !courseId.trim()) throw missing;
      const [row] = await loadOfferings(tx, courseId);
      if (!row) throw missing;
      const { course, assessments, marks, summary, resultByEnrolment } = row;
      return {
        summary,
        enrolments: course.enrolments.map(({ id, student }) => ({
          id, studentNumber: student.studentId, name: `${student.firstName} ${student.lastName}`,
          academicStatus: student.status, resultStatus: resultByEnrolment.get(id)?.status ?? null,
        })),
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

  return { getDashboard, getOffering };
}
