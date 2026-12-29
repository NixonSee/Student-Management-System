import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/server";
import RoleLanding from "@/components/shared/RoleLanding";

export const metadata: Metadata = { title: "Admin | ABC University" };

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  return (
    <RoleLanding title="Admin page" name={user.name}>
      <Link href="/admin/results" className="mb-4 block rounded-lg border border-violet-200 px-4 py-3 text-center text-sm font-semibold text-violet-800 hover:bg-violet-50">
        Examination Results
      </Link>
    </RoleLanding>
  );
}
