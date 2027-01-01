"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import type { CohortKey } from "../cohort";
import { publishSemester } from "./publication";
import { ReadinessServiceError } from "./service";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// The only results write available to administrators: publish one semester result.
export async function publishSemesterAction(key: CohortKey, version: string, confirmed: boolean) {
  const admin = await requireRole("ADMIN");
  let published;
  try {
    published = await publishSemester(getPrisma(), admin.id, key, version, confirmed);
  } catch (error) {
    return { ok: false, message: error instanceof ReadinessServiceError
      ? error.message : "Unable to confirm publication. Refresh the Semester Review and check it again." };
  }
  revalidatePath("/admin/results", "layout");
  return { ok: true, message: `Published ${plural(published.results, "result")} for ${plural(published.students, "student")} `
    + `across ${plural(published.moduleGroups, "module group")}. These results are now final.` };
}
