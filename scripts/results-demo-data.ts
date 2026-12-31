import {
  Prisma, type Assessments, type Courses, type CourseLecturers, type Enrolments, type Marks, type Result,
} from "../src/generated/prisma/client";
import { calculateResult } from "../src/lib/results/result-calculation";
import { assessReadiness } from "../src/lib/results/readiness";

export const prefix = "RESULTS-DEMO-";
export const adminId = "DEMO-ADMIN-USER";
export const lecturerId = "DEMO-LECTURER-001";
export const students = Array.from({ length: 10 }, (_, index) => {
  const number = String(index + 1).padStart(3, "0");
  return { id: `STUDENT-${number}`, userId: `DEMO-USER-STUDENT-${number}`, studentId: `DEMO${number}` };
});

export type DemoData = {
  courses: Courses[];
  assignments: CourseLecturers[];
  enrolments: Enrolments[];
  assessments: Assessments[];
  marks: Marks[];
  results: Omit<Result, "remarks">[];
};

// Each triple is assignment / quiz / final exam. Student 001 is first in every row.
const modules = [
  { code: "CT024-8-2-WEB", name: "Web Development", semester: "2026-S1", status: "PUBLISHED",
    scores: [[80,16,72], [94,19,88], [68,14,62], [55,12,51], [35,8,30],
      [73,15,77], [60,0,64], [50,10,49.98], [82,17,79], [63,14,60]] },
  { code: "CT025-8-2-CN", name: "Computer Networks", semester: "2026-S1", status: "PUBLISHED",
    scores: [[50,10,40], [88,17,90], [72,15,76], [64,11,58], [42,6,19],
      [62,14,61], [76,16,70], [49,11,48.6], [90,18,85], [66,13,67]] },
  { code: "CT026-8-2-AI", name: "Artificial Intelligence", semester: "2026-S2", status: "READY",
    scores: [[83,15,76], [91,19,96], [53,12,52], [64,14,63], [0,5,21],
      [70,12,74], [78,17,81], [50,10,50], [86,16,77], [58,9,54]] },
  { code: "CT027-8-2-CYB", name: "Cybersecurity", semester: "2026-S2", status: "DRAFT",
    scores: [[72,15,65], [95,20,89], [55,11,55], [69,14,71], [31,4,24],
      [81,16,79.39], [64,12,63], [50,10,49.99], [76,15,74], [52,8,42]] },
  { code: "CT028-8-2-DA", name: "Data Analytics", semester: "2026-S2", status: "PUBLISHED",
    scores: [[80,11,70], [92,18,90], [71,14,68], [61,11,55], [39,8,36],
      [80,16,79.99], [73,14,78], [53,10,52], [89,19,95], [62,13,60]] },
] as const;

const components = [
  { name: "Assignment", type: "ASSIGNMENT", maxMark: 100, weight: 30 },
  { name: "Quiz", type: "QUIZ", maxMark: 20, weight: 20 },
  { name: "Final Examination", type: "FINAL_EXAM", maxMark: 100, weight: 50 },
] as const;

export function buildDemo(): DemoData {
  const data: DemoData = { courses: [], assignments: [], enrolments: [], assessments: [], marks: [], results: [] };
  for (const { code, name, semester, status, scores } of modules) {
    const courseId = prefix + code;
    // Historical entry dates follow the November creation of the shared seed accounts.
    const day = (date: number) => new Date(Date.UTC(2026, semester === "2026-S1" ? 10 : 11, date, 2));
    data.courses.push({ id: courseId, code, name, semester, groupNumber: 1, credits: null });
    data.assignments.push({ id: courseId + "-LECT", courseId, lecturerId, assignedAt: day(2) });
    const assessments = components.map(({ name, type, maxMark, weight }, index) => ({
      id: courseId + "-" + type, courseId, name, type,
      maxMark: new Prisma.Decimal(maxMark), weight: new Prisma.Decimal(weight),
      status: "RELEASED" as const, createdAt: day(4), submittedById: lecturerId,
      submittedAt: day(8 + index * 5), releasedAt: day(9 + index * 5), updatedAt: day(9 + index * 5),
    }));
    data.assessments.push(...assessments);
    for (const [index, student] of students.entries()) {
      const enrolmentId = courseId + "-" + student.studentId;
      data.enrolments.push({ id: enrolmentId, courseId, studentId: student.id, registeredById: adminId, registeredAt: day(3) });
      const inputs = assessments.map((assessment, position) => {
        const score = new Prisma.Decimal(scores[index][position]);
        data.marks.push({ id: enrolmentId + "-" + assessment.type, assessmentId: assessment.id,
          enrolmentId, score, updatedAt: day(7 + position * 5) });
        return { score, weight: assessment.weight, maxMark: assessment.maxMark };
      });
      const result = calculateResult(inputs);
      if (!result.ok) throw new Error(result.error);
      if (status === "READY") continue;
      const { grade, outcome, finalPercentage } = result.value;
      const publishedAt = status === "PUBLISHED" ? day(22) : null;
      data.results.push({
        id: enrolmentId + "-RESULT", enrolmentId, grade, outcome, status,
        finalPercentage: new Prisma.Decimal(finalPercentage.toString()),
        calculatedAt: day(20), createdAt: day(20), updatedAt: publishedAt ?? day(20),
        publishedAt, publishedById: publishedAt ? adminId : null,
      });
    }
  }
  return data;
}

export function demoSummaries(data: DemoData) {
  return data.courses.map((course) => {
    const enrolments = data.enrolments.filter((entry) => entry.courseId === course.id);
    const ids = new Set(enrolments.map((entry) => entry.id));
    return assessReadiness({
      ...course,
      enrolments: enrolments.map((entry) => ({ ...entry, student: { status: "ACTIVE" } })),
      assessments: data.assessments.filter((item) => item.courseId === course.id),
      marks: data.marks.filter((mark) => ids.has(mark.enrolmentId)),
      results: data.results.filter((row) => ids.has(row.enrolmentId)),
    });
  });
}

export function demoCounts(data: DemoData) {
  return {
    offerings: data.courses.length, lecturerAssignments: data.assignments.length, enrolments: data.enrolments.length,
    assessments: data.assessments.length, marks: data.marks.length,
    drafts: data.results.filter((row) => row.status === "DRAFT").length,
    published: data.results.filter((row) => row.status === "PUBLISHED").length,
  };
}
