import { notFound } from "next/navigation";
import MarksManager from "@/components/lecturer/MarksManager";
import { courses, initialAssessments, getCourseRoster } from "@/lib/lecturer/mock-data";

export default async function AssessmentMarksPage({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
}) {
  const { courseId, assessmentId } = await params;
  const course = courses.find((item) => item.id === courseId);
  if (!course) notFound();

  // New demo assessments only exist in the session provider, not server fixtures.
  if (!assessmentId.startsWith("demo-") && !initialAssessments.some((item) => item.id === assessmentId && item.courseId === courseId)) {
    notFound();
  }

  return <MarksManager key={assessmentId} course={course} assessmentId={assessmentId} roster={getCourseRoster(courseId)} />;
}
