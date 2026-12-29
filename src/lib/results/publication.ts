import { draftChanges, type DraftSource } from "./drafts";

const outdated = "The drafts are outdated or inconsistent. Recalculate and review the results before publishing.";

// Use on both the read-only review and a freshly loaded, locked offering.
export function publicationIssue(source: DraftSource, now: Date): string | null {
  const { summary, results, assessments } = source;
  if (summary.locked) return "This offering already contains published results and is locked.";
  if (summary.issues.length) {
    return summary.draftOperation === "recalculate" ? outdated : summary.issues[0].message;
  }
  if (summary.status !== "DRAFT" || !results.length || results.length !== summary.enrolmentCount) {
    return "A complete set of draft results is required before publication.";
  }
  if (assessments.some((item) => !item.releasedAt || item.releasedAt > now) || summary.latestSource > now.getTime()) {
    return "Check the assessment release and source dates before publishing.";
  }
  return draftChanges(source, now).length ? outdated : null;
}
