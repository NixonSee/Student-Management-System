import type { PrismaClient } from "../../../generated/prisma/client";
import { DraftError, planDrafts } from "../drafts";
import type { DraftOperation } from "../readiness";
import { conflict, withLockedOffering } from "./mutation";

// userId is supplied only by the authenticated Server Action.
export async function saveDrafts(db: PrismaClient, userId: string, courseId: string,
  operation: DraftOperation, version: string) {
  return withLockedOffering(db, userId, courseId, version, async (tx, source) => {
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
  });
}
