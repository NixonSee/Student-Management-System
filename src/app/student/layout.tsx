import type { ReactNode } from "react";
import AppShell, { type ShellNavGroup } from "@/components/ui/AppShell";
import { logoutAction } from "@/lib/auth/actions";
import { requireRole } from "@/lib/auth/server";

const groups: ShellNavGroup[] = [{
  label: "My studies",
  items: [
    { label: "My Profile", href: "/student", icon: "idcard", exact: true },
    { label: "Examination Results", href: "/student/results", icon: "results", exact: true },
  ],
}];

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("STUDENT");
  return (
    <AppShell roleLabel="Student" homeHref="/student" groups={groups} accountName={user.name} accountDetail="Student" signOutAction={logoutAction}>
      {children}
    </AppShell>
  );
}
