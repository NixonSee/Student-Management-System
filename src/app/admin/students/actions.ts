"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import type { StudentFields } from "@/lib/student/fields";
import { createStudentService, type StudentVersion } from "@/lib/student/service";

type FormState = { error: string; values: StudentFields };

export async function saveStudent(
  record: StudentVersion | null,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const admin = await requireRole("ADMIN");
  const result = await createStudentService(getPrisma()).saveRecord(admin.id, record, form);
  if (!result.ok) return { values: result.values, error: result.error };
  revalidatePath("/admin", "layout");
  revalidatePath("/student");
  redirect(`/admin/students/${result.id}?saved=${record ? "updated" : "registered"}`);
}

export async function issueActivationCode(profileId: string, email: string) {
  const admin = await requireRole("ADMIN");
  try {
    const code = await createStudentService(getPrisma()).issueCode(admin.id, profileId, email);
    if (code) return { code, error: "" };
    return { code: "", error: "This student is no longer eligible. Reload their profile." };
  } catch {
    return { code: "", error: "Could not create a code. Please try again." };
  }
}
