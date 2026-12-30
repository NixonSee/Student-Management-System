"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/server";
import { roleHome } from "@/lib/auth/roles";
import { normalizeEmail } from "@/lib/auth/service";
import { acceptablePassword } from "@/lib/auth/password";
import { beginLogin } from "@/lib/auth/throttle";
import { getPrisma } from "@/lib/db/prisma";
import { createStudentService } from "@/lib/student/service";

const invalid = "Check your university email and activation code. If the code has expired, request a new one.";

export async function activateStudent(_previous: { email: string; error: string }, form: FormData) {
  const current = await getCurrentUser();
  if (current) redirect(roleHome(current.role));
  const email = normalizeEmail(String(form.get("email") ?? "")) ?? "";
  const code = String(form.get("code") ?? "").trim();
  const password = form.get("password");
  if (!email || !code) return { email, error: invalid };
  if (typeof password !== "string" || !acceptablePassword(password)) {
    return { email, error: "Choose a password between 15 and 128 characters." };
  }
  if (password !== form.get("confirm")) return { email, error: "The passwords do not match." };
  if (password === code) return { email, error: "Choose a password different from your activation code." };
  const finish = beginLogin("activate:" + email);
  if (!finish) return { email, error: "Too many attempts. Try again in 10 minutes." };

  let activated = false;
  try {
    activated = await createStudentService(getPrisma()).activate(email, code, password);
    if (!activated) return { email, error: invalid };
  } catch {
    return { email, error: "Activation is unavailable. Please try again shortly." };
  } finally {
    finish(activated);
  }
  revalidatePath("/admin/students/[id]", "page");
  redirect("/login?activated=1");
}
