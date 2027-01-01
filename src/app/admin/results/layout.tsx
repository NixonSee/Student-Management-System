import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Examination Results | ABC University" };

export default async function ResultsLayout({ children }: { children: ReactNode }) {
  await requireRole("ADMIN");
  return children;
}
