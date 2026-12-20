import type { Mark, MarkEntries, RosterEntry } from "./types";

export type ScoreResult =
  | { ok: true; score: number | null }
  | { ok: false; error: string };

export function validateScore(input: string, maxMark: number): ScoreResult {
  const value = input.trim();
  if (value === "") return { ok: true, score: null };
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
    return { ok: false, error: "Enter a non-negative number with up to two decimal places." };
  }
  const score = Number(value);
  if (!Number.isFinite(score) || Math.round(score * 100) > Math.round(maxMark * 100)) {
    return { ok: false, error: `Mark must be between 0 and ${maxMark}.` };
  }
  return { ok: true, score };
}

export function toMarkEntries(marks: Mark[], assessmentId: string): MarkEntries {
  return Object.fromEntries(marks.filter((mark) => mark.assessmentId === assessmentId).map((mark) => [
    mark.enrolmentId,
    mark.score === null ? "" : String(mark.score),
  ]));
}

export function inspectMarkEntries(entries: MarkEntries, roster: RosterEntry[], maxMark: number) {
  const scores: Record<string, number | null> = {};
  const errors: Record<string, string> = {};
  let entered = 0;
  let missing = 0;
  for (const entry of roster) {
    const result = validateScore(entries[entry.enrolmentId] ?? "", maxMark);
    if (!result.ok) {
      errors[entry.enrolmentId] = result.error;
      continue;
    }
    scores[entry.enrolmentId] = result.score;
    if (result.score === null) missing++;
    else entered++;
  }
  return { scores, errors, entered, missing, invalid: Object.keys(errors).length };
}
