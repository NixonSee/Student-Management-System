import { notFound } from "next/navigation";
import { courses } from "@/lib/lecturer/mock-data";
import AssessmentManager from "@/components/lecturer/AssessmentManager";

export function generateStaticParams() {
  return courses.map((course) => ({ courseId: course.id }));
}

export default async function CourseAssessmentsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const course = courses.find((item) => item.id === courseId);
  if (!course) notFound();
  return <AssessmentManager course={course} />;
}
