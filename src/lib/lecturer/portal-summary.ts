import type { Assessment, Course, Mark } from "./types";

export function buildAssessmentRows(assessments: Assessment[], courses: Course[], marks: Mark[]) {
  const courseById = new Map(courses.map((course) => [course.id, course]));
  const savedCounts = new Map<string, Set<string>>();
  for (const mark of marks) {
    if (mark.score === null) continue;
    const entries = savedCounts.get(mark.assessmentId) ?? new Set<string>();
    entries.add(mark.enrolmentId);
    savedCounts.set(mark.assessmentId, entries);
  }
  return assessments.flatMap((assessment) => {
    const course = courseById.get(assessment.courseId);
    if (!course) return [];
    const entered = savedCounts.get(assessment.id)?.size ?? 0;
    const total = course.enrolledStudents;
    const percentage = total > 0 ? Math.min(100, Math.floor(entered / total * 100)) : 0;
    return [{ assessment, course, entered, total, percentage, href: `/lecturer/marks/${course.id}/${assessment.id}` }];
  });
}

export type AssessmentRow = ReturnType<typeof buildAssessmentRows>[number];

// Overview aggregates the same saved assessment × enrolment marks as the queue.
export function buildOverviewSummary(assessments: Assessment[], courses: Course[], marks: Mark[]) {
  const rows = buildAssessmentRows(assessments, courses, marks);
  const statusCounts = {
    DRAFT: rows.filter(({ assessment }) => assessment.status === "DRAFT").length,
    SUBMITTED: rows.filter(({ assessment }) => assessment.status === "SUBMITTED").length,
    RELEASED: rows.filter(({ assessment }) => assessment.status === "RELEASED").length,
  };
  const courseProgress = courses.map((course) => {
    const courseRows = rows.filter((row) => row.course.id === course.id);
    const total = courseRows.reduce((sum, row) => sum + row.total, 0);
    const entered = courseRows.reduce((sum, row) => sum + row.entered, 0);
    const remaining = Math.max(0, total - entered);
    // Never display a rounded 100% until every required mark is saved.
    const percentage = total === 0 ? 0 : entered >= total ? 100 : Math.min(99, Math.round(entered / total * 100));
    return { course, total, entered, remaining, percentage };
  });
  const savedMarks = courseProgress.reduce((sum, row) => sum + row.entered, 0);
  const requiredMarks = courseProgress.reduce((sum, row) => sum + row.total, 0);
  const tasks = [
    ...rows.filter(({ assessment }) => assessment.status === "SUBMITTED"),
    ...rows.filter(({ assessment, entered, total }) => assessment.status === "DRAFT" && total > 0 && entered >= total),
    ...rows.filter(({ assessment, entered, total }) => assessment.status === "DRAFT" && (total === 0 || entered < total)),
  ];
  return { rows, statusCounts, courseProgress, savedMarks, requiredMarks, tasks };
}
