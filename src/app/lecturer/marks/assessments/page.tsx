import AssessmentWorkspace from "@/components/lecturer/AssessmentWorkspace";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";

export default async function AssessmentsPage() {
  const { courses, assessments, marks } = await getLecturerWorkspace();
  return <AssessmentWorkspace mode="assessments" courses={courses} assessments={assessments} marks={marks} />;
}
