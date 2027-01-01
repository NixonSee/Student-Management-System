import { Prisma, type PrismaClient } from "../../../generated/prisma/client";
import type { CohortKey } from "../cohort";
import { readCohortKey } from "../cohort-links";
import { planSemesterPublication, type PublicationRefusal } from "../semester-publication";
import { conflict, guardedTransaction, lockOffering } from "./mutation";
import { cohortVersion, loadCohortSources, ReadinessServiceError, requireActiveAdmin } from "./service";

const refusalCodes: Record<PublicationRefusal, ReadinessServiceError["code"]> = {
  NOT_FOUND: "NOT_FOUND", PUBLISHED: "INVALID", BLOCKED: "INVALID", REGISTRATION: "INVALID", INCONSISTENT: "CONFLICT",
};

// Publishes every remaining result of one Programme + Intake + Semester in one transaction.
// The request names only the semester result and the reviewed version; membership,
// readiness and every value are re-derived here from locked records.
export async function publishSemester(db: PrismaClient, userId: string, requested: CohortKey, version: string, confirmed: boolean) {
  if (confirmed !== true) throw new ReadinessServiceError("INVALID", "Confirm that you have reviewed and approved publication.");
  const key = readCohortKey({ programme: requested?.programme, intake: requested?.intake, semester: requested?.semester });
  if (!key) throw new ReadinessServiceError("NOT_FOUND", "Semester results are unavailable.");
  if (typeof version !== "string" || !/^[0-9a-f]{64}$/.test(version)) throw new ReadinessServiceError("CONFLICT", conflict);

  return guardedTransaction(db, async (tx) => {
    await requireActiveAdmin(tx, userId, true);
    const courses = () => tx.courses.findMany({ select: { id: true, semester: true } });
    const discovered = planSemesterPublication(await loadCohortSources(tx, await courses(), key.semester), key);
    if (!discovered.ok && discovered.code === "NOT_FOUND") throw new ReadinessServiceError("NOT_FOUND", discovered.reason);

    // Fixed lock order for every publisher: cohort students, then module groups, by id.
    // Locking students FOR UPDATE stops new enrolments for them from committing meanwhile.
    if (discovered.studentIds.length) {
      await tx.$queryRaw`SELECT id FROM "Student" WHERE id IN (${Prisma.join(discovered.studentIds)}) ORDER BY id FOR UPDATE`;
    }
    for (const id of discovered.offeringIds) await lockOffering(tx, id);

    // Re-read under the locks and compare with what the administrator reviewed.
    const sources = await loadCohortSources(tx, await courses(), key.semester);
    const plan = planSemesterPublication(sources, key);
    if (plan.offeringIds.join("\n") !== discovered.offeringIds.join("\n")
      || plan.studentIds.join("\n") !== discovered.studentIds.join("\n") || cohortVersion(sources, key) !== version) {
      throw new ReadinessServiceError("CONFLICT", conflict);
    }
    if (!plan.ok) throw new ReadinessServiceError(refusalCodes[plan.code], plan.reason);

    const now = new Date();
    const published = { status: "PUBLISHED" as const, calculatedAt: now, publishedAt: now, publishedById: userId };
    const creates = plan.writes.filter((write) => !write.resultId);
    if (creates.length) {
      const { count } = await tx.result.createMany({
        data: creates.map(({ enrolmentId, finalPercentage, grade, outcome }) => ({
          enrolmentId, finalPercentage, grade, outcome, ...published,
        })),
      });
      if (count !== creates.length) throw new ReadinessServiceError("CONFLICT", conflict);
    }
    // Legacy drafts keep their identity and remarks; only current values and publication fields change.
    for (const write of plan.writes) {
      if (!write.resultId || !write.updatedAt) continue;
      const { count } = await tx.result.updateMany({
        where: {
          id: write.resultId, enrolmentId: write.enrolmentId, status: "DRAFT", publishedAt: null, publishedById: null,
          updatedAt: new Date(write.updatedAt),
        },
        data: { finalPercentage: write.finalPercentage, grade: write.grade, outcome: write.outcome, ...published },
      });
      if (count !== 1) throw new ReadinessServiceError("CONFLICT", conflict);
    }
    return {
      students: plan.summary.studentsReceiving, moduleGroups: plan.summary.moduleGroups.length,
      results: plan.writes.length, publishedAt: now.toISOString(),
    };
  });
}
