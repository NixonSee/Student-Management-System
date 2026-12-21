import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import RoleLanding from "@/components/shared/RoleLanding";

export const metadata: Metadata = { title: "Student | ABC University" };

export default async function StudentPage() {
  const user = await requireRole("STUDENT");
  return <RoleLanding title="Student page" name={user.name} />;
}
