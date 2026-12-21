import LecturerOverview from "@/components/lecturer/LecturerOverview";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";

export default async function OverviewPage() {
  const { courses, assessments, marks } = await getLecturerWorkspace();
  return <LecturerOverview courses={courses} assessments={assessments} marks={marks} />;
}
