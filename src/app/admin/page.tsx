import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/server";
import RoleLanding from "@/components/shared/RoleLanding";

export const metadata: Metadata = { title: "Admin | ABC University" };

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  return <RoleLanding title="Admin page" name={user.name} />;
}
