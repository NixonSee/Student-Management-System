import { Prisma, type PrismaClient } from "../../../generated/prisma/client";
import { loadOffering, ReadinessServiceError, requireActiveAdmin, validateCourseId } from "./service";

export const conflict = "The offering changed or is being updated. Refresh and review it before trying again.";

// Lock parents first. PostgreSQL's foreign-key checks then also prevent new
// enrolments, assessments, marks or results from joining this offering mid-write.
// Read Committed lets the subsequent reads see changes committed while waiting.
async function lockOffering(tx: Prisma.TransactionClient, courseId: string) {
  const [course] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Courses" WHERE id = ${courseId} FOR UPDATE`;
  if (!course) throw new ReadinessServiceError("NOT_FOUND", "Module offering is unavailable.");
  await tx.$queryRaw`SELECT id FROM "Enrolments" WHERE "courseId" = ${courseId} ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`
    SELECT s.id FROM "Student" s JOIN "Enrolments" e ON e."studentId" = s.id
    WHERE e."courseId" = ${courseId} ORDER BY s.id FOR SHARE OF s`;
  await tx.$queryRaw`SELECT id FROM "Assessments" WHERE "courseId" = ${courseId} ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`
    SELECT m.id FROM "Marks" m JOIN "Assessments" a ON a.id = m."assessmentId"
    WHERE a."courseId" = ${courseId} ORDER BY m.id FOR UPDATE OF m`;
  await tx.$queryRaw`
    SELECT r.id FROM "Result" r JOIN "Enrolments" e ON e.id = r."enrolmentId"
    WHERE e."courseId" = ${courseId} ORDER BY r.id FOR UPDATE OF r`;
}

// All results mutations follow the same lock order and validate a new snapshot.
export async function withLockedOffering<T>(
  db: PrismaClient, userId: string, courseId: string, version: string,
  work: (tx: Prisma.TransactionClient, source: Awaited<ReturnType<typeof loadOffering>>) => Promise<T>,
) {
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
      await requireActiveAdmin(tx, userId, true);
      validateCourseId(courseId);
      await lockOffering(tx, courseId);
      const source = await loadOffering(tx, courseId);
      if (source.summary.locked) {
        throw new ReadinessServiceError("CONFLICT", "This offering already contains published results and is locked.");
      }
      if (version !== source.version) throw new ReadinessServiceError("CONFLICT", conflict);
      return work(tx, source);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError
      && (["P2002", "P2003", "P2028", "P2034"].includes(error.code)
        || (error.code === "P2010" && ["55P03", "40P01"].includes(String(error.meta?.code))))) {
      throw new ReadinessServiceError("CONFLICT", conflict);
    }
    throw error;
  }
}
