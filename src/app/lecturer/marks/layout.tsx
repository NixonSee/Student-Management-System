import type { Metadata } from "next";
import type { ReactNode } from "react";
import PortalShell, { type PortalNavGroup } from "@/components/shared/PortalShell";
import { LecturerDemoProvider } from "@/components/lecturer/LecturerDemoProvider";
import { courses } from "@/lib/lecturer/mock-data";

export const metadata: Metadata = {
  title: "Lecturer Portal | ABC University",
  description: "Lecturer mark submission and assessment management.",
};

const groups: PortalNavGroup[] = [
  { label: "WORKSPACE", items: [
    { label: "Overview", href: "/lecturer/marks/overview", icon: "dashboard", exact: true },
    { label: "My Courses", href: "/lecturer/marks", icon: "course", exact: true, relatedHrefs: courses.map((course) => `/lecturer/marks/${course.id}`) },
    { label: "Assessments", href: "/lecturer/marks/assessments", icon: "assessments", exact: true },
    { label: "Mark Submission", href: "/lecturer/marks/submissions", icon: "marks", exact: true },
  ] },
  { label: "ASSIGNED COURSES", collapsible: true, items: courses.map((course) => ({
    label: course.name,
    href: `/lecturer/marks/${course.id}`,
    icon: "course",
  })) },
];

export default function LecturerMarksLayout({ children }: { children: ReactNode }) {
  return (
    <LecturerDemoProvider>
      <PortalShell role="Lecturer" homeHref="/lecturer/marks/overview" groups={groups} demoNotice="Demo data · resets on refresh">
        {children}
      </PortalShell>
    </LecturerDemoProvider>
  );
}
