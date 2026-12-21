import CourseCatalog from "@/components/lecturer/CourseCatalog";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";

export default async function LecturerMarksPage() {
  const { courses, assessments } = await getLecturerWorkspace();
  return <CourseCatalog courses={courses} assessments={assessments} />;
}
