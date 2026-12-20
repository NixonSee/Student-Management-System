import type { Assessment, Course, Mark, RosterEntry } from "./types";

// Re-export the public types for compatibility with existing lecturer pages.
export * from "./types";

export const demoLecturerId = "DEMO-LECTURER-001";

// Temporary fixtures: replace with lecturer-filtered PostgreSQL queries.
export const courses: Course[] = [
  { id: "COURSE001", code: "CT021-8-2-DEV", name: "Development and Operations", semester: "2026-S2", groupNumber: 1, enrolledStudents: 32 },
  { id: "COURSE002", code: "CT022-8-2-SE", name: "Software Engineering", semester: "2026-S2", groupNumber: 2, enrolledStudents: 30 },
  { id: "COURSE003", code: "CT023-8-2-DB", name: "Database Systems", semester: "2026-S2", groupNumber: 1, enrolledStudents: 34 },
];

export const initialAssessments: Assessment[] = [
  { id: "ASM001", courseId: "COURSE001", name: "Assignment 1", type: "ASSIGNMENT", maxMark: 100, weight: 30, status: "DRAFT" },
  { id: "ASM002", courseId: "COURSE001", name: "Quiz 1", type: "QUIZ", maxMark: 20, weight: 20, status: "DRAFT" },
  { id: "ASM003", courseId: "COURSE002", name: "Software Design Project", type: "PROJECT", maxMark: 100, weight: 50, status: "DRAFT" },
  { id: "ASM004", courseId: "COURSE002", name: "Quiz 1", type: "QUIZ", maxMark: 20, weight: 20, status: "RELEASED", submittedAt: "2026-12-01T02:00:00.000Z", submittedById: demoLecturerId, releasedAt: "2026-12-02T02:00:00.000Z" },
  { id: "ASM005", courseId: "COURSE003", name: "SQL Practical Test", type: "TEST", maxMark: 50, weight: 40, status: "DRAFT" },
];

// Synthetic students reused across course offerings, with unique enrolment IDs.
// These are not real student records.
export const roster: RosterEntry[] = courses.flatMap((course) =>
  Array.from({ length: course.enrolledStudents }, (_, index) => {
    const number = String(index + 1).padStart(3, "0");
    return {
      enrolmentId: `ENR-${course.id}-${number}`,
      courseId: course.id,
      studentId: `STUDENT-${number}`,
      studentNumber: `DEMO${number}`,
      studentName: `Demo Student ${number}`,
    };
  }),
);

export function getCourseRoster(courseId: string): RosterEntry[] {
  return roster.filter((entry) => entry.courseId === courseId);
}

// Assignment 1 deliberately has two unentered scores for an easy submission demo.
// The released quiz has a complete roster and is read-only.
export const initialMarks: Mark[] = initialAssessments.flatMap((assessment) => {
  if (assessment.id !== "ASM001" && assessment.id !== "ASM004") return [];
  const rows = getCourseRoster(assessment.courseId);
  return rows
    .slice(0, assessment.status === "DRAFT" ? rows.length - 2 : rows.length)
    .map((entry, index) => ({
      id: `MARK-${assessment.id}-${entry.enrolmentId}`,
      assessmentId: assessment.id,
      enrolmentId: entry.enrolmentId,
      score: Math.round(assessment.maxMark * (55 + (index * 7) % 40)) / 100,
      updatedAt: "2026-12-01T02:00:00.000Z",
    }));
});
