import type { PrismaClient } from "../../../generated/prisma/client";
import { publicationIssue } from "../publication";
import { conflict, withLockedOffering } from "./mutation";
import { ReadinessServiceError } from "./service";

export async function publishResults(db: PrismaClient, userId: string, courseId: string,
  version: string, confirmed: boolean) {
  if (confirmed !== true) throw new ReadinessServiceError("INVALID", "Confirm that you have reviewed and approved publication.");
  return withLockedOffering(db, userId, courseId, version, async (tx, source) => {
    const publishedAt = new Date();
    const issue = publicationIssue(source, publishedAt);
    if (issue) throw new ReadinessServiceError("INVALID", issue);

    // The exact result rows are locked. Only publication fields change.
    const { count } = await tx.result.updateMany({
      where: {
        id: { in: source.results.map((row) => row.id) }, enrolment: { courseId },
        status: "DRAFT", publishedAt: null, publishedById: null,
      },
      data: { status: "PUBLISHED", publishedAt, publishedById: userId },
    });
    if (count !== source.summary.enrolmentCount) throw new ReadinessServiceError("CONFLICT", conflict);
    return count;
  });
}
