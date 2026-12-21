import type { Metadata } from "next";
import type { ReactNode } from "react";
import PortalShell, { type PortalNavGroup } from "@/components/shared/PortalShell";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";
import { logoutAction } from "@/lib/auth/actions";

export const metadata: Metadata = {
  title: "Lecturer Portal | ABC University",
  description: "Lecturer mark submission and assessment management.",
};

function navigationGroups(courses: Awaited<ReturnType<typeof getLecturerWorkspace>>["courses"]): PortalNavGroup[] {
  return [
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
}

export default async function LecturerMarksLayout({ children }: { children: ReactNode }) {
  const { lecturer, courses } = await getLecturerWorkspace();
  return (
    <PortalShell role="Lecturer" homeHref="/lecturer/marks/overview" groups={navigationGroups(courses)} accountName={lecturer.name} signOutAction={logoutAction}>
      {children}
    </PortalShell>
  );
}
