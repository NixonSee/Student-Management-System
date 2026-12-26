// Presentation only: a bounded, deterministic palette shared by all course cards.
// The database ID (not the array position) keeps the accent stable after filtering.
const courseAccents = ["teal", "sand", "violet", "blue"] as const;
export type CourseAccent = (typeof courseAccents)[number];

export function courseAccent(courseId: string): CourseAccent {
  let hash = 0;
  for (let i = 0; i < courseId.length; i++) {
    hash = (Math.imul(hash, 31) + courseId.charCodeAt(i)) >>> 0;
  }
  return courseAccents[hash % courseAccents.length];
}
