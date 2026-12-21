import AssessmentWorkspace from "@/components/lecturer/AssessmentWorkspace";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";

export default async function SubmissionsPage() {
  const { courses, assessments, marks } = await getLecturerWorkspace();
  return <AssessmentWorkspace mode="submissions" courses={courses} assessments={assessments} marks={marks} />;
}
