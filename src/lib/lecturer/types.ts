export const assessmentTypes = [
  "ASSIGNMENT",
  "QUIZ",
  "TEST",
  "PROJECT",
  "FINAL_EXAM",
] as const;

export type AssessmentType = (typeof assessmentTypes)[number];
export type AssessmentStatus = "DRAFT" | "SUBMITTED" | "RELEASED";

export type Assessment = {
  id: string;
  courseId: string;
  name: string;
  type: AssessmentType;
  maxMark: number;
  weight: number;
  status: AssessmentStatus;
  submittedAt?: string;
  submittedById?: string;
  releasedAt?: string;
};

export type Course = {
  id: string;
  code: string;
  name: string;
  semester: string;
  groupNumber: number;
  enrolledStudents: number;
};

// Joined roster view: enrolmentId is the foreign key used by Marks.
// Student display IDs are never used as relational keys.
export type RosterEntry = {
  enrolmentId: string;
  courseId: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
};

export type Mark = {
  id: string;
  assessmentId: string;
  enrolmentId: string;
  score: number | null;
  updatedAt: string;
};

export type MarkEntries = Record<string, string>;

export const assessmentTypeLabels: Record<AssessmentType, string> = {
  ASSIGNMENT: "Assignment",
  QUIZ: "Quiz",
  TEST: "Test",
  PROJECT: "Project",
  FINAL_EXAM: "Final Exam",
};
