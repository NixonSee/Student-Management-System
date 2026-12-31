"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { createStudentService } from "@/lib/student/service";
import { readContact, type Contact } from "@/lib/student/contact";

type State = Contact & { error: string };

export async function saveContact(updatedAt: string, _previous: State, form: FormData): Promise<State> {
  const user = await requireRole("STUDENT");
  try {
    const result = await createStudentService(getPrisma()).saveContact(user.id, updatedAt, form);
    if (result.error) return result;
  } catch {
    return { ...readContact(form), error: "Could not save your contact details. Try again shortly." };
  }
  revalidatePath("/student");
  revalidatePath("/admin/students", "page");
  revalidatePath("/admin/students/[id]", "page");
  redirect("/student?saved=1#contact");
}
