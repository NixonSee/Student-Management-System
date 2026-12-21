import { notFound } from "next/navigation";
import MarksManager from "@/components/lecturer/MarksManager";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";

export default async function AssessmentMarksPage({ params }: {
  params: Promise<{ courseId: string; assessmentId: string }>;
}) {
  const { courseId, assessmentId } = await params;
  const { courses, assessments, roster, marks } = await getLecturerWorkspace();
  const course = courses.find((item) => item.id === courseId);
  const assessment = assessments.find((item) => item.id === assessmentId && item.courseId === courseId);
  if (!course || !assessment) notFound();
  return <MarksManager key={assessmentId} course={course} assessment={assessment}
    roster={roster.filter((entry) => entry.courseId === courseId)}
    marks={marks.filter((mark) => mark.assessmentId === assessmentId)} />;
}
