import type { Metadata } from "next";
import AppShell, { type ShellNavGroup } from "@/components/ui/AppShell";
import { logoutAction } from "@/lib/auth/actions";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Admin Portal | ABC University" };

const groups: ShellNavGroup[] = [{
  label: "Administration",
  items: [
    { label: "Overview", href: "/admin", icon: "home", exact: true },
    { label: "Student management", href: "/admin/students", icon: "users" },
    { label: "Examination Results", href: "/admin/results", icon: "results" },
  ],
}];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireRole("ADMIN");
  return (
    <AppShell roleLabel="Admin" homeHref="/admin" groups={groups} accountName={admin.name} accountDetail={admin.email} signOutAction={logoutAction}>
      {children}
    </AppShell>
  );
}
