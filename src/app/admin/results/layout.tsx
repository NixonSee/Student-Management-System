import type { Metadata } from "next";
import type { ReactNode } from "react";
import PortalShell from "@/components/shared/PortalShell";
import { logoutAction } from "@/lib/auth/actions";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Examination Results | ABC University" };

export default async function ResultsLayout({ children }: { children: ReactNode }) {
  const admin = await requireRole("ADMIN");
  return (
    <PortalShell role="Admin" homeHref="/admin" accountName={admin.name} signOutAction={logoutAction}
      groups={[{ label: "Workspace", items: [
        { label: "Admin Home", href: "/admin", icon: "dashboard", exact: true },
        { label: "Examination Results", href: "/admin/results", icon: "marks" },
      ] }]}>
      {children}
    </PortalShell>
  );
}
