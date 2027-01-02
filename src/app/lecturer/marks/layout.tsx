import type { Metadata } from "next";
import type { ReactNode } from "react";
import AppShell, { type ShellNavGroup } from "@/components/ui/AppShell";
import { getLecturerWorkspace } from "@/lib/lecturer/server/workspace";
import { logoutAction } from "@/lib/auth/actions";

export const metadata: Metadata = {
  title: "Lecturer Portal | ABC University",
  description: "Lecturer mark submission and assessment management.",
};

function navigationGroups(courses: Awaited<ReturnType<typeof getLecturerWorkspace>>["courses"]): ShellNavGroup[] {
  return [
    { label: "Teaching", items: [
      { label: "Overview", href: "/lecturer/marks/overview", icon: "home", exact: true },
      { label: "My Courses", href: "/lecturer/marks", icon: "book", exact: true, relatedHrefs: courses.map((course) => `/lecturer/marks/${course.id}`) },
      { label: "Assessments", href: "/lecturer/marks/assessments", icon: "layers", exact: true },
      { label: "Mark Submission", href: "/lecturer/marks/submissions", icon: "inbox", exact: true },
    ] },
    { label: "Assigned courses", collapsible: true, items: courses.map((course) => ({
      label: course.name,
      detail: `${course.semester} · Group ${course.groupNumber}`,
      href: `/lecturer/marks/${course.id}`,
      icon: "file",
    })) },
  ];
}

export default async function LecturerMarksLayout({ children }: { children: ReactNode }) {
  const { lecturer, courses } = await getLecturerWorkspace();
  return (
    <AppShell roleLabel="Lecturer" homeHref="/lecturer/marks/overview" groups={navigationGroups(courses)}
      accountName={lecturer.name} accountDetail="Lecturer" signOutAction={logoutAction}>
      {children}
    </AppShell>
  );
}
