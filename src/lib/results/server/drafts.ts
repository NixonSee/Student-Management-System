import { Prisma, type PrismaClient } from "../../../generated/prisma/client";
import { DraftError, planDrafts } from "../drafts";
import type { DraftOperation } from "../readiness";
import { loadOffering, ReadinessServiceError, requireActiveAdmin, validateCourseId } from "./service";

const conflict = "The offering changed or is being updated. Refresh and review it before trying again.";

// Lock parents first. PostgreSQL's foreign-key checks then also prevent new
// enrolments, assessments, marks or results from joining this offering mid-write.
// Read Committed lets the subsequent reads see changes committed while waiting.
async function lockOffering(tx: Prisma.TransactionClient, courseId: string) {
  await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
  const [course] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Courses" WHERE id = ${courseId} FOR UPDATE`;
  if (!course) throw new ReadinessServiceError("NOT_FOUND", "Module offering is unavailable.");
  await tx.$queryRaw`SELECT id FROM "Enrolments" WHERE "courseId" = ${courseId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Assessments" WHERE "courseId" = ${courseId} FOR UPDATE`;
  await tx.$queryRaw`
    SELECT m.id FROM "Marks" m JOIN "Assessments" a ON a.id = m."assessmentId"
    WHERE a."courseId" = ${courseId} FOR UPDATE OF m`;
  await tx.$queryRaw`
    SELECT r.id FROM "Result" r JOIN "Enrolments" e ON e.id = r."enrolmentId"
    WHERE e."courseId" = ${courseId} FOR UPDATE OF r`;
}

// userId is supplied only by the authenticated Server Action.
export async function saveDrafts(db: PrismaClient, userId: string, courseId: string,
  operation: DraftOperation, version: string) {
  try {
    return await db.$transaction(async (tx) => {
      await requireActiveAdmin(tx, userId);
      validateCourseId(courseId);
      await lockOffering(tx, courseId);
      const source = await loadOffering(tx, courseId);
      if (version !== source.version) throw new DraftError(conflict);
      const changes = planDrafts(source, operation, new Date());
      if (operation === "generate") {
        const created = await tx.result.createMany({
          data: changes.map((row) => ({ ...row, status: "DRAFT" })),
        });
        if (created.count !== source.summary.enrolmentCount) throw new DraftError(conflict);
      } else {
        for (const { enrolmentId, ...data } of changes) {
          const previous = source.resultByEnrolment.get(enrolmentId);
          if (!previous) throw new DraftError(conflict);
          const updated = await tx.result.updateMany({
            where: {
              id: previous.id, enrolmentId, updatedAt: previous.updatedAt,
              status: "DRAFT", publishedAt: null, publishedById: null,
            },
            data,
          });
          if (updated.count !== 1) throw new DraftError(conflict);
        }
      }
      return { total: source.summary.enrolmentCount, changed: changes.length };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError
      && (["P2002", "P2003", "P2028", "P2034"].includes(error.code)
        || (error.code === "P2010" && ["55P03", "40P01"].includes(String(error.meta?.code))))) {
      throw new DraftError(conflict);
    }
    throw error;
  }
}
