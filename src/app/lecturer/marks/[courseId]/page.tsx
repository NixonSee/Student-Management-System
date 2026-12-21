import { notFound } from "next/navigation";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";
import AssessmentManager from "@/components/lecturer/AssessmentManager";

export default async function CourseAssessmentsPage({ params }: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const { courses, assessments, marks } = await getLecturerWorkspace();
  const course = courses.find((item) => item.id === courseId);
  if (!course) notFound();
  const items = assessments.filter((item) => item.courseId === courseId);
  const ids = new Set(items.map((item) => item.id));
  return <AssessmentManager key={courseId} course={course} assessments={items} marks={marks.filter((mark) => ids.has(mark.assessmentId))} />;
}
